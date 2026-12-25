import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { makeTestDb, type TestDb } from "@/test/db";
import { at, fakeDeps, seedHost, seedLink } from "./bookingFixtures.test-helpers";
import { insertBooking, signal, typeId } from "./linkFixtures.test-helpers";
import { offeredSlots, type SchedulingDeps } from "./offered";

let h: TestDb;
let meeting: string;

beforeAll(async () => {
  h = await makeTestDb();
  meeting = await typeId(h.db);
}, 60_000);
afterAll(async () => {
  await h.close();
});

async function setup(patch: Partial<Parameters<typeof seedLink>[1]> = {}) {
  const host = await seedHost(h.db);
  const made = await seedLink(h.db, { ownerId: host.id, activityTypeId: meeting, ...patch });
  return { host, ...made, ...fakeDeps() };
}

type Query = Parameters<typeof offeredSlots>[2];

async function times(deps: SchedulingDeps, patch: Omit<Query, "range" | "durationMinutes">) {
  const range = { start: new Date(at("09:00")), end: new Date(at("11:00")) };
  const r = await offeredSlots(
    h.db,
    deps,
    { ...patch, range, durationMinutes: patch.link.durationMinutes },
    signal,
  );
  return r.ok ? r.value.map((start) => start.toISOString().slice(11, 16)) : r.error.id;
}

const half = (from: string, to: string) => ({ start: new Date(at(from)), end: new Date(at(to)) });

describe("offeredSlots", () => {
  it("leaves out Google busy times", async () => {
    const { host, link, deps, calendar } = await setup();
    calendar.busy.push(half("09:30", "10:00"));

    expect(await times(deps, { link, hostId: host.id, own: null, fresh: true })).toEqual([
      "09:00",
      "10:00",
      "10:30",
    ]);
  });

  it("offers the booking's own time again when rescheduling", async () => {
    const { host, link, deps, calendar } = await setup({
      kind: "specific",
      weeklyHours: null,
      offeredStarts: [at("09:30"), at("10:00")],
    });
    const booking = await insertBooking(h.db, {
      linkId: link.id,
      hostId: host.id,
      typeId: meeting,
      dueAt: new Date(at("09:30")),
    });
    calendar.busy.push(half("09:30", "10:00"));
    const base = { link, hostId: host.id, fresh: true };
    const own = { activityId: booking.activityId, interval: half("09:30", "10:00") };

    expect(await times(deps, { ...base, own: null })).toBe(ERROR_IDS.SCHED_LINK_CLOSED);
    expect(await times(deps, { ...base, own })).toEqual(["09:30", "10:00"]);
  });

  it("answers unavailable when Google fails and logs only the error id and the host id", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { host, link, deps, calendar } = await setup();
    const failure = new AppError(ERROR_IDS.SCHED_CALENDAR_API_DISABLED, "message about Jane", {
      reason: "jane@example.com",
    });
    calendar.failNext("freeBusy", failure);

    expect(await times(deps, { link, hostId: host.id, own: null, fresh: true })).toBe(
      ERROR_IDS.SCHED_UNAVAILABLE,
    );

    const calls = logged.mock.calls;
    logged.mockRestore();
    expect(calls).toEqual([
      ["calendar check failed", { id: ERROR_IDS.SCHED_CALENDAR_API_DISABLED, hostId: host.id }],
    ]);
  });

  it("asks once for any range within the same UTC days when browsing", async () => {
    const { host, link, deps, calendar } = await setup({
      bufferBeforeMinutes: 15,
      bufferAfterMinutes: 15,
    });
    const browse = { link, hostId: host.id, own: null, fresh: false };

    await times(deps, browse);
    calendar.busy.push(half("09:00", "17:00"));

    expect(await times(deps, browse)).toEqual(["09:00", "09:30", "10:00", "10:30"]);
    expect(calendar.calls).toEqual(["freeBusy"]);
    expect(await times(deps, { ...browse, fresh: true })).toEqual([]);
  });

  it("asks Google for the range widened by the buffers and duration", async () => {
    const { host, link, deps, calendar } = await setup({
      bufferBeforeMinutes: 60,
      bufferAfterMinutes: 60,
    });
    calendar.busy.push(half("08:00", "08:30"), half("12:00", "12:30"));

    expect(await times(deps, { link, hostId: host.id, own: null, fresh: true })).toEqual([
      "09:30",
      "10:00",
      "10:30",
    ]);
  });
});
