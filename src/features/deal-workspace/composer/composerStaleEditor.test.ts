import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGBOSS_QUEUE_ACTIVITY_REMINDER } from "@/constants/jobNames";
import { isoToZonedParts } from "@/features/activities/activityTime";
import { updateActivity } from "@/features/activities/activityUpdate";
import { getActivityForEdit } from "@/features/activities/getForEdit";
import type { PermSetUser } from "@/features/permissions/effective";
import { book } from "@/features/scheduling/book";
import { at, bookingRequest, startBoss } from "@/features/scheduling/bookingFixtures.test-helpers";
import { signal, typeId } from "@/features/scheduling/linkFixtures.test-helpers";
import { rescheduleBooking } from "@/features/scheduling/manage";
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
});
afterAll(async () => {
  await queue.stop();
  await h.close();
});

async function openedBeforeTheInviteeMovedIt(to = at("14:00")) {
  const m = await bookedMeeting(h.db, meeting);
  const actor: PermSetUser = {
    id: m.host.id,
    type: "admin",
    isActive: true,
    groupIds: new Set(),
    flags: new Set(),
  };
  const loaded = await getActivityForEdit(h.db, actor, m.activity.id, signal);
  if (!loaded.ok) throw loaded.error;
  const opened = draftOf(loaded.value, localZone());

  const move = { manageToken: m.manageToken, start: to };
  expect(await rescheduleBooking(h.db, m.deps, move, signal)).toMatchObject({ ok: true });
  await markSynced(h.db, m.booking.id);
  const other = bookingRequest({ start: at("10:00"), email: "other@example.com" });
  expect(await book(h.db, m.deps, m.share.token, other, signal)).toMatchObject({ ok: true });

  const save = (change: Partial<ActivityDraft>) => {
    const input = buildActivityUpdateInput(
      m.activity.id,
      opened,
      { ...opened, ...change },
      localZone(),
    );
    return input === null ? null : updateActivity(h.db, actor, input, signal);
  };
  return { ...m, opened, save, jobs: await jobCount(h.db, m.booking.id) };
}

describe("an editor opened before the invitee moved the meeting", () => {
  it("saves a note without moving the meeting back or telling Google", async () => {
    const m = await openedBeforeTheInviteeMovedIt();

    expect(await m.save({ note: "<p>Bring slides</p>" })).toMatchObject({ ok: true });

    const stored = await rows(h.db, m.booking.id);
    expect(stored.activity).toMatchObject({
      dueAt: new Date(at("14:00")),
      durationMinutes: 30,
      note: "<p>Bring slides</p>",
    });
    expect(stored.booking.googleStatus).toBe("synced");
    expect(await jobCount(h.db, m.booking.id)).toBe(m.jobs);
  });

  it("measures the length from the stored start when the end is changed with its date", async () => {
    const m = await openedBeforeTheInviteeMovedIt();
    const { date, time } = isoToZonedParts(at("15:00"), false, localZone());

    expect(await m.save({ endDate: date, endTime: time })).toMatchObject({ ok: true });

    expect((await rows(h.db, m.booking.id)).activity).toMatchObject({
      dueAt: new Date(at("14:00")),
      endAt: new Date(at("15:00")),
      durationMinutes: 60,
    });
  });

  it.each([
    ["later that day", at("14:00")],
    ["on an earlier day", at("14:00", "07")],
  ])("gives the meeting, now %s, the length the owner sees", async (_, movedTo) => {
    const m = await openedBeforeTheInviteeMovedIt(movedTo);
    const shownStart = m.activity.dueAt?.getTime() ?? Number.NaN;
    const fortyMinutesOn = new Date(shownStart + 40 * 60_000).toISOString();
    const { time } = isoToZonedParts(fortyMinutesOn, false, localZone());

    expect(await m.save({ endTime: time })).toMatchObject({ ok: true });

    expect((await rows(h.db, m.booking.id)).activity).toMatchObject({
      dueAt: new Date(movedTo),
      endAt: null,
      durationMinutes: 40,
    });
  });

  it("still moves the meeting when the owner changes the time", async () => {
    const m = await openedBeforeTheInviteeMovedIt();
    const { date, time } = isoToZonedParts(at("16:00"), false, localZone());

    const start = { startDate: date, startTime: time };
    const moved = withStart({ ...m.opened, hiddenLength: null }, start, localZone());
    expect(await m.save(moved)).toMatchObject({ ok: true });

    expect((await rows(h.db, m.booking.id)).activity).toMatchObject({
      dueAt: new Date(at("16:00")),
      durationMinutes: 30,
    });
    expect(await jobCount(h.db, m.booking.id)).toBe(m.jobs + 1);
  });
});
