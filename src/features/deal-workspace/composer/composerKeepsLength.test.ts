import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGBOSS_QUEUE_ACTIVITY_REMINDER } from "@/constants/jobNames";
import { isoToZonedParts } from "@/features/activities/activityTime";
import { updateActivity } from "@/features/activities/activityUpdate";
import { getActivityForEdit } from "@/features/activities/getForEdit";
import type { PermSetUser } from "@/features/permissions/effective";
import { at, startBoss } from "@/features/scheduling/bookingFixtures.test-helpers";
import { signal, typeId } from "@/features/scheduling/linkFixtures.test-helpers";
import {
  bookedMeeting,
  jobCount,
  markSynced,
  rows,
} from "@/features/scheduling/manageFixtures.test-helpers";
import { makeTestDb, type TestDb } from "@/test/db";
import { localZone } from "@/test/localZone";
import { type ActivityDraft, buildActivityUpdateInput, draftOf } from "./composerHelpers";
import { withStart } from "./composerTimes";

let h: TestDb;
let queue: Awaited<ReturnType<typeof startBoss>>;
let meeting: string;

beforeAll(async () => {
  h = await makeTestDb();
  queue = await startBoss(h.url);
  await queue.boss.createQueue(PGBOSS_QUEUE_ACTIVITY_REMINDER);
  meeting = await typeId(h.db);
}, 60_000);
afterAll(async () => {
  await queue.stop();
  await h.close();
});

async function openedInComposer() {
  const { host, booking, activity } = await bookedMeeting(h.db, meeting);
  await markSynced(h.db, booking.id);
  const actor: PermSetUser = {
    id: host.id,
    type: "admin",
    isActive: true,
    groupIds: new Set(),
    flags: new Set(),
  };
  const loaded = await getActivityForEdit(h.db, actor, activity.id, signal);
  if (!loaded.ok) throw loaded.error;
  const opened = draftOf(loaded.value, localZone());
  const save = (change: Partial<ActivityDraft>) => {
    const input = buildActivityUpdateInput(
      activity.id,
      opened,
      { ...opened, ...change },
      localZone(),
    );
    return input === null ? null : updateActivity(h.db, actor, input, signal);
  };
  const moveStart = (start: { startDate: string; startTime: string }) =>
    save(withStart({ ...opened, hiddenLength: null }, start, localZone()));
  return { booking, save, moveStart };
}

describe("a booked meeting saved from the composer", () => {
  it("keeps its length and queues no Google change when only the subject changes", async () => {
    const { booking, save } = await openedInComposer();
    const before = await jobCount(h.db, booking.id);

    expect(await save({ subject: "Renamed" })).toMatchObject({ ok: true });

    const after = await rows(h.db, booking.id);
    expect(after.activity).toMatchObject({ subject: "Renamed", durationMinutes: 30, endAt: null });
    expect(after.booking.googleStatus).toBe("synced");
    expect(await jobCount(h.db, booking.id)).toBe(before);
  });

  it.each([
    ["on the same day", new Date(at("14:00"))],
    ["to just before midnight", new Date(2030, 0, 8, 23, 45)],
  ])("keeps its length when only the start moves %s", async (_, start) => {
    const { booking, moveStart } = await openedInComposer();
    const { date, time } = isoToZonedParts(start.toISOString(), false, localZone());

    expect(await moveStart({ startDate: date, startTime: time })).toMatchObject({ ok: true });

    const { activity } = await rows(h.db, booking.id);
    expect(activity).toMatchObject({ dueAt: start, durationMinutes: 30 });
    expect(activity.endAt?.getTime() ?? start.getTime() + 30 * 60_000).toBe(
      start.getTime() + 30 * 60_000,
    );
  });
});
