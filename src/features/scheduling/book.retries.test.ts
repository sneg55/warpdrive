import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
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
import { insertBooking, signal, typeId } from "./linkFixtures.test-helpers";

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

async function setup() {
  const host = await seedHost(h.db);
  const made = await seedLink(h.db, { ownerId: host.id, activityTypeId: meeting });
  return { host, ...made, ...fakeDeps() };
}

async function untilAQueryWaitsOnALock() {
  for (;;) {
    const { rows } = await h.pool.query(`
      SELECT 1 FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'`);
    if (rows.length > 0) return;
    await sleep(20);
  }
}

describe("book and a repeated key", () => {
  it("returns the booking the first request made while the retry's Google call failed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { host, token, deps, calendar } = await setup();
    const request = bookingRequest();
    const first: string[] = [];
    const slowRetry = {
      ...deps,
      resolveCalendar: async (hostId: string, abort: AbortSignal) => {
        const made = await book(h.db, deps, token, request, signal);
        if (made.ok) first.push(made.value.booking.id);
        calendar.failNext("freeBusy", new AppError(ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE, "down"));
        return deps.resolveCalendar(hostId, abort);
      },
    };

    const retry = await book(h.db, slowRetry, token, request, signal);

    expect(first).toHaveLength(1);
    expect(retry).toMatchObject({
      ok: true,
      value: { created: false, booking: { id: first[0] } },
    });
    expect(await rowsOfHost(h.db, host.id)).toEqual({ activities: 1, bookings: 1 });
    vi.restoreAllMocks();
  });

  it("refuses a key another host is committing at the same moment", async () => {
    const mine = await setup();
    const other = await setup();
    const key = randomUUID();
    let attempt: ReturnType<typeof book> | undefined;

    await h.db.transaction(async (tx) => {
      await insertBooking(tx, {
        linkId: other.link.id,
        hostId: other.host.id,
        typeId: meeting,
        dueAt: new Date(at("10:00")),
        idempotencyKey: key,
      });
      const request = bookingRequest({ idempotencyKey: key });
      attempt = book(h.db, mine.deps, mine.token, request, signal);
      await untilAQueryWaitsOnALock();
    });

    expect(await attempt).toMatchObject({
      ok: false,
      error: { id: ERROR_IDS.SCHED_INPUT_INVALID },
    });
    expect(await rowsOfHost(h.db, mine.host.id)).toEqual({ activities: 0, bookings: 0 });
  });

  it("still throws on any other unique violation", async () => {
    const { token, deps } = await setup();
    await h.pool.query(`
      CREATE FUNCTION clash() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE unique_violation USING CONSTRAINT = 'some_other_unique'; END $$`);
    await h.pool.query(`
      CREATE TRIGGER clash BEFORE INSERT ON scheduling_bookings
      FOR EACH ROW EXECUTE FUNCTION clash()`);

    try {
      await expect(book(h.db, deps, token, bookingRequest(), signal)).rejects.toMatchObject({
        cause: { constraint: "some_other_unique" },
      });
    } finally {
      await h.pool.query("DROP TRIGGER clash ON scheduling_bookings");
      await h.pool.query("DROP FUNCTION clash");
    }
  });
});
