import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { makeTestDb, type TestDb } from "@/test/db";
import { book } from "./book";
import {
  at,
  bookingRequest,
  fakeDeps,
  rowsOfHost,
  seedHost,
  seedLink,
  startBoss,
} from "./bookingFixtures.test-helpers";
import type { BookingRequest } from "./bookingRequest";
import { insertBooking, signal, typeId } from "./linkFixtures.test-helpers";
import type { SchedulingDeps } from "./offered";

let h: TestDb;
let queue: Awaited<ReturnType<typeof startBoss>>;
let meeting: string;

beforeAll(async () => {
  h = await makeTestDb();
  queue = await startBoss(h.url);
  meeting = await typeId(h.db);
}, 60_000);
afterAll(async () => {
  await queue.stop();
  await h.close();
});

async function hostWithLink(patch: Partial<Parameters<typeof seedLink>[1]> = {}) {
  const host = await seedHost(h.db);
  const made = await seedLink(h.db, { ownerId: host.id, activityTypeId: meeting, ...patch });
  return { host, ...made };
}

function arrivingTogether(count: number): SchedulingDeps {
  const { deps } = fakeDeps();
  let open = () => {};
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  let waiting = count;
  return {
    ...deps,
    resolveCalendar: async (hostId, abort) => {
      waiting -= 1;
      if (waiting === 0) open();
      await gate;
      return deps.resolveCalendar(hostId, abort);
    },
  };
}

async function race(attempts: [string, Partial<BookingRequest>][]) {
  const deps = arrivingTogether(attempts.length);
  const results = await Promise.all(
    attempts.map(([token, patch]) => book(h.db, deps, token, bookingRequest(patch), signal)),
  );
  return results.map((r) => (r.ok ? `created:${r.value.created}` : r.error.id)).sort();
}

const single = { activities: 1, bookings: 1 };

describe("book under concurrency", () => {
  it("gives one slot to one of two invitees", async () => {
    const { host, token } = await hostWithLink();

    const outcome = await race([
      [token, { email: "a@example.com" }],
      [token, { email: "b@example.com" }],
    ]);

    expect(outcome).toEqual([ERROR_IDS.SCHED_SLOT_TAKEN, "created:true"]);
    expect(await rowsOfHost(h.db, host.id)).toEqual(single);
  });

  it("does not double-book a host across two links whose slots overlap", async () => {
    const { host, token } = await hostWithLink();
    const long = await seedLink(h.db, {
      ownerId: host.id,
      activityTypeId: meeting,
      durationMinutes: 60,
    });

    const outcome = await race([
      [token, { start: at("09:30"), email: "a@example.com" }],
      [long.token, { start: at("09:00"), email: "b@example.com" }],
    ]);

    expect(outcome).toEqual([ERROR_IDS.SCHED_SLOT_TAKEN, "created:true"]);
    expect(await rowsOfHost(h.db, host.id)).toEqual(single);
  });

  it("books once when one request is sent twice at the same time", async () => {
    const { host, token } = await hostWithLink();
    const twice = { idempotencyKey: randomUUID() };

    const outcome = await race([
      [token, twice],
      [token, twice],
    ]);

    expect(outcome).toEqual(["created:false", "created:true"]);
    expect(await rowsOfHost(h.db, host.id)).toEqual(single);
  });

  it("books a specific link once when two times are taken together", async () => {
    const { host, token } = await hostWithLink({
      kind: "specific",
      weeklyHours: null,
      offeredStarts: [at("10:00"), at("14:00")],
    });

    const outcome = await race([
      [token, { start: at("10:00"), email: "a@example.com" }],
      [token, { start: at("14:00"), email: "b@example.com" }],
    ]);

    expect(outcome).toEqual([ERROR_IDS.SCHED_LINK_CLOSED, "created:true"]);
    expect(await rowsOfHost(h.db, host.id)).toEqual(single);
  });

  it("holds the per-email limit when two slots are taken together", async () => {
    const { host, link, token } = await hostWithLink();
    for (const day of ["10", "11"]) {
      await insertBooking(h.db, {
        linkId: link.id,
        hostId: host.id,
        typeId: meeting,
        dueAt: new Date(at("10:00", day)),
      });
    }

    const outcome = await race([
      [token, { start: at("10:00") }],
      [token, { start: at("14:00") }],
    ]);

    expect(outcome).toEqual([ERROR_IDS.SCHED_TOO_MANY_BOOKINGS, "created:true"]);
    expect(await rowsOfHost(h.db, host.id)).toEqual({ activities: 3, bookings: 3 });
  });
});
