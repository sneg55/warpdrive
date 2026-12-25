import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { schedulingLinks } from "@/db/schema";
import { makeTestDb, type TestDb } from "@/test/db";
import { book } from "./book";
import {
  bookingRequest,
  fakeDeps,
  rowsOfHost,
  seedHost,
  seedLink,
  startBoss,
} from "./bookingFixtures.test-helpers";
import { signal, typeId } from "./linkFixtures.test-helpers";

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

async function bookWhileOwnerChanges(patch: Partial<typeof schedulingLinks.$inferInsert>) {
  const host = await seedHost(h.db);
  const { link, token } = await seedLink(h.db, { ownerId: host.id, activityTypeId: meeting });
  const { deps } = fakeDeps();
  const during = {
    ...deps,
    resolveCalendar: async (hostId: string, abort: AbortSignal) => {
      await h.db.update(schedulingLinks).set(patch).where(eq(schedulingLinks.id, link.id));
      return deps.resolveCalendar(hostId, abort);
    },
  };
  const r = await book(h.db, during, token, bookingRequest(), signal);
  return { r, rows: await rowsOfHost(h.db, host.id) };
}

const none = { activities: 0, bookings: 0 };

describe("book when the link changes while Google is asked", () => {
  it("answers unavailable for a deleted link", async () => {
    const { r, rows } = await bookWhileOwnerChanges({ deletedAt: new Date() });

    expect(r).toMatchObject({ ok: false, error: { id: ERROR_IDS.SCHED_UNAVAILABLE } });
    expect(rows).toEqual(none);
  });

  it("takes the snapshot from the link as it is inside the transaction", async () => {
    const { r } = await bookWhileOwnerChanges({ meetingName: "Demo" });

    expect(r).toMatchObject({
      ok: true,
      value: {
        booking: { meetingName: "Demo" },
        activity: { subject: "Demo with Jane Doe" },
      },
    });
  });

  it.each([
    ["the meeting is lengthened", { durationMinutes: 60 }],
    ["the buffer before grows", { bufferBeforeMinutes: 15 }],
    ["the buffer after grows", { bufferAfterMinutes: 15 }],
  ])("refuses the slot when %s past what Google was asked", async (_name, patch) => {
    const { r, rows } = await bookWhileOwnerChanges(patch);

    expect(r).toMatchObject({ ok: false, error: { id: ERROR_IDS.SCHED_SLOT_TAKEN } });
    expect(rows).toEqual(none);
  });

  it("books a shortened meeting, which Google already answered for", async () => {
    const { r } = await bookWhileOwnerChanges({ durationMinutes: 15 });

    expect(r).toMatchObject({ ok: true, value: { booking: { durationMinutes: 15 } } });
  });
});
