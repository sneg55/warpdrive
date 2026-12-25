import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { makeTestDb, type TestDb } from "@/test/db";
import { at, NOW, startBoss } from "./bookingFixtures.test-helpers";
import { signal, typeId } from "./linkFixtures.test-helpers";
import { cancelBooking } from "./manage";
import { bookedMeeting, jobCount, rows } from "./manageFixtures.test-helpers";
import { lockHost } from "./offered";

let h: TestDb;
let queue: Awaited<ReturnType<typeof startBoss>>;
let meeting: string;

beforeAll(async () => {
  h = await makeTestDb();
  queue = await startBoss(h.url);
  meeting = await typeId(h.db);
});
afterAll(async () => {
  await queue.stop();
  await h.close();
});

describe("cancel when things change after the first look", () => {
  it("cancels once when both requests read the booking as active", async () => {
    const m = await bookedMeeting(h.db, meeting);
    let reads = 0;
    let bothRead = () => {};
    const read = new Promise<void>((resolve) => {
      bothRead = resolve;
    });
    const now = () => {
      reads += 1;
      if (reads === 2) bothRead();
      return NOW;
    };

    const pending = await h.db.transaction(async (tx) => {
      await lockHost(tx, m.host.id);
      const cancel = () => cancelBooking(h.db, { now }, m.manageToken, signal);
      const both = Promise.all([cancel(), cancel()]);
      await read;
      return { both };
    });
    const results = await pending.both;

    expect(results.map((r) => r.ok && r.value.changed).sort()).toEqual([false, true]);
    expect(await jobCount(h.db, m.booking.id)).toBe(2);
  });

  it("refuses a meeting that starts while it waits for the host", async () => {
    const m = await bookedMeeting(h.db, meeting);
    let reads = 0;
    const now = () => {
      reads += 1;
      return reads === 1 ? NOW : new Date(at("10:00"));
    };

    const r = await cancelBooking(h.db, { now }, m.manageToken, signal);

    expect(r).toMatchObject({ ok: false, error: { id: ERROR_IDS.SCHED_BOOKING_STARTED } });
    expect((await rows(h.db, m.booking.id)).booking.status).toBe("booked");
  });
});
