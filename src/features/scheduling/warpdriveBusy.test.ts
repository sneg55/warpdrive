import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  activities,
  activityTypes,
  schedulingBookings,
  schedulingLinks,
  schedulingShares,
} from "@/db/schema";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb, type TestDb } from "@/test/db";
import { generateSlots } from "./slots";
import { warpdriveBusy } from "./warpdriveBusy";

const signal = new AbortController().signal;
const at = (time: string) => new Date(`2027-01-04T${time}:00.000Z`);
const range = { start: at("09:00"), end: at("17:00") };

let h: TestDb;
let typeId: string;
let hostId: string;
let otherId: string;
let serial = 0;

beforeAll(async () => {
  h = await makeTestDb();
  const [type] = await h.db.select().from(activityTypes).where(eq(activityTypes.key, "meeting"));
  typeId = type!.id;
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  hostId = (await seedUser(h.db)).id;
  otherId = (await seedUser(h.db)).id;
});

async function addActivity(values: Partial<typeof activities.$inferInsert> = {}): Promise<string> {
  const [row] = await h.db
    .insert(activities)
    .values({
      typeId,
      subject: "Meeting",
      ownerId: hostId,
      assigneeId: hostId,
      dueAt: at("10:00"),
      durationMinutes: 30,
      ...values,
    })
    .returning();
  return row!.id;
}

async function book(activityId: string, status: "booked" | "cancelled" = "booked") {
  const [link] = await h.db
    .insert(schedulingLinks)
    .values({
      ownerId: hostId,
      kind: "general",
      meetingName: "Intro",
      activityTypeId: typeId,
      timeZone: "UTC",
      weeklyHours: { "1": [], "2": [], "3": [], "4": [], "5": [], "6": [], "7": [] },
    })
    .returning();
  const token = `token-${++serial}`;
  const [share] = await h.db
    .insert(schedulingShares)
    .values({ linkId: link!.id, token })
    .returning();
  await h.db.insert(schedulingBookings).values({
    linkId: link!.id,
    shareId: share!.id,
    hostId,
    activityId,
    status,
    inviteeName: "Jane",
    inviteeEmail: "jane@example.com",
    inviteeTimeZone: "UTC",
    meetingName: "Intro",
    durationMinutes: 45,
    videoMode: "none",
    manageToken: token,
    idempotencyKey: token,
    googleEventId: token,
  });
}

const busy = (excludeActivityId: string | null = null) =>
  warpdriveBusy(h.db, { hostId, range, excludeActivityId }, signal);

describe("warpdriveBusy", () => {
  it("returns a timed activity assigned to the host as Dates", async () => {
    await addActivity();
    expect(await busy()).toEqual([{ start: at("10:00"), end: at("10:30") }]);
  });

  it("leaves out deleted, done, all-day, untimed and other people's activities", async () => {
    await addActivity({ deletedAt: new Date() });
    await addActivity({ done: true });
    await addActivity({ allDay: true });
    await addActivity({ dueAt: null });
    await addActivity({ assigneeId: otherId });
    expect(await busy()).toEqual([]);
  });

  it("leaves out the excluded activity only", async () => {
    const own = await addActivity();
    await book(own);
    await addActivity({ dueAt: at("12:00") });
    expect(await busy(own)).toEqual([{ start: at("12:00"), end: at("12:30") }]);
  });

  it("prefers end_at over duration", async () => {
    await addActivity({ endAt: at("11:45") });
    expect(await busy()).toEqual([{ start: at("10:00"), end: at("11:45") }]);
  });

  it.each([
    "10:00",
    "09:30",
  ])("uses the duration when end_at is %s, not after the start", async (end) => {
    await addActivity({ endAt: at(end) });
    expect(await busy()).toEqual([{ start: at("10:00"), end: at("10:30") }]);
  });

  it("gives an activity with no length a zero-length interval that removes its slot", async () => {
    await addActivity({ durationMinutes: null });
    const intervals = await busy();
    expect(intervals).toEqual([{ start: at("10:00"), end: at("10:00") }]);
    const slots = generateSlots({
      rule: { kind: "specific", offeredStarts: [at("10:00"), at("10:30")] },
      range,
      now: at("00:00"),
      durationMinutes: 30,
      busy: intervals,
    });
    expect(slots).toEqual([at("10:30")]);
  });

  it("gives a booked activity with no length of its own the booking's duration", async () => {
    await book(await addActivity({ dueAt: at("08:30"), durationMinutes: null }));
    expect(await busy()).toEqual([{ start: at("08:30"), end: at("09:15") }]);
  });

  it("ignores the duration of a cancelled booking", async () => {
    await book(await addActivity({ durationMinutes: null }), "cancelled");
    expect(await busy()).toEqual([{ start: at("10:00"), end: at("10:00") }]);
  });

  it("gives a new assignee and the host the length of a booking on a reassigned activity", async () => {
    await book(await addActivity({ durationMinutes: null, assigneeId: otherId }));
    const booked = [{ start: at("10:00"), end: at("10:45") }];
    const theirs = { hostId: otherId, range, excludeActivityId: null };
    expect(await warpdriveBusy(h.db, theirs, signal)).toEqual(booked);
    expect(await busy()).toEqual(booked);
  });

  it("includes what runs into the range and what has no length at its start", async () => {
    await addActivity({ dueAt: at("08:30"), durationMinutes: 60 });
    await addActivity({ dueAt: at("09:00"), durationMinutes: null });
    const found = await busy();
    expect(found).toHaveLength(2);
    expect(found).toEqual(
      expect.arrayContaining([
        { start: at("08:30"), end: at("09:30") },
        { start: at("09:00"), end: at("09:00") },
      ]),
    );
  });

  it("leaves out what ends as the range starts or starts as it ends", async () => {
    await addActivity({ dueAt: at("08:30") });
    await addActivity({ dueAt: at("17:00") });
    expect(await busy()).toEqual([]);
  });

  it("keeps blocking the host of an active booking whose activity was reassigned", async () => {
    await book(await addActivity({ assigneeId: otherId }));
    expect(await busy()).toEqual([{ start: at("10:00"), end: at("10:30") }]);
  });

  it("does not block the host of a cancelled booking on a reassigned activity", async () => {
    await book(await addActivity({ assigneeId: otherId }), "cancelled");
    expect(await busy()).toEqual([]);
  });

  it("returns an activity once when it is both assigned to and booked with the host", async () => {
    await book(await addActivity());
    expect(await busy()).toHaveLength(1);
  });

  it("stops when the signal is already aborted", async () => {
    const aborted = AbortSignal.abort();
    await expect(
      warpdriveBusy(h.db, { hostId, range, excludeActivityId: null }, aborted),
    ).rejects.toMatchObject({ name: "AbortError" });
  });
});
