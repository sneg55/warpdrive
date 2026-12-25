import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { activities, deals, organizations, persons } from "@/db/schema";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb, type TestDb } from "@/test/db";
import { at, startBoss } from "./bookingFixtures.test-helpers";
import { signal, typeId } from "./linkFixtures.test-helpers";
import { type MeetingOnRecords, meetingOnRecords } from "./recordDeletion.test-helpers";
import { warpdriveBusy } from "./warpdriveBusy";

const CALL = { start: new Date(at("10:00", "10")), end: new Date(at("10:30", "10")) };
const DAY = { start: new Date(at("00:00", "10")), end: new Date(at("23:59", "10")) };
const BOOKED_DAY = { start: new Date(at("00:00")), end: new Date(at("23:59")) };
const TABLES = { deal: deals, person: persons, organization: organizations } as const;
type Kind = keyof typeof TABLES;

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

const idOf = (m: MeetingOnRecords) => ({
  deal: m.dealId,
  person: m.personId,
  organization: m.orgId,
});

async function callOn(m: MeetingOnRecords, linked: Kind[]) {
  const ids = idOf(m);
  const link = (kind: Kind) => (linked.includes(kind) ? ids[kind] : null);
  await h.db.insert(activities).values({
    typeId: meeting,
    subject: "Call",
    ownerId: m.host.id,
    assigneeId: m.host.id,
    dueAt: CALL.start,
    durationMinutes: 30,
    dealId: link("deal"),
    personId: link("person"),
    orgId: link("organization"),
  });
}

async function markDeleted(m: MeetingOnRecords, kind: Kind) {
  const table = TABLES[kind];
  await h.db
    .update(table)
    .set({ deletedAt: new Date() })
    .where(eq(table.id, idOf(m)[kind]));
}

const busyOf = (hostId: string, range = DAY) =>
  warpdriveBusy(h.db, { hostId, range, excludeActivityId: null }, signal);

const ALL: Kind[] = ["deal", "person", "organization"];

describe("warpdriveBusy and the records an activity is on", () => {
  it.each<[string, Kind[], Kind[]]>([
    ["its deal", ["deal"], ["deal"]],
    ["its person", ["person"], ["person"]],
    ["its organization", ["organization"], ["organization"]],
    ["its deal, although its person is there", ALL, ["deal"]],
    ["its person, although its organization is there", ["person", "organization"], ["person"]],
  ])("does not block a call once %s is deleted", async (_name, linked, deleted) => {
    const m = await meetingOnRecords(h.db, meeting);
    await callOn(m, linked);
    expect(await busyOf(m.host.id)).toEqual([CALL]);

    for (const kind of deleted) await markDeleted(m, kind);

    expect(await busyOf(m.host.id)).toEqual([]);
  });

  it.each<[string, Kind[], Kind[]]>([
    ["a live deal whose person and organization are deleted", ALL, ["person", "organization"]],
    ["a live person of a deleted organization", ["person", "organization"], ["organization"]],
    ["no record", [], ALL],
  ])("still blocks a call on %s", async (_name, linked, deleted) => {
    const m = await meetingOnRecords(h.db, meeting);
    await callOn(m, linked);

    for (const kind of deleted) await markDeleted(m, kind);

    expect(await busyOf(m.host.id)).toEqual([CALL]);
  });

  it("always blocks the host and the assignee of a booked meeting", async () => {
    const m = await meetingOnRecords(h.db, meeting);
    const colleague = await seedUser(h.db);
    await h.db
      .update(activities)
      .set({ assigneeId: colleague.id })
      .where(eq(activities.id, m.activity.id));
    await markDeleted(m, "deal");

    const booked = [{ start: new Date(at("10:00")), end: new Date(at("10:30")) }];
    expect(await busyOf(m.host.id, BOOKED_DAY)).toEqual(booked);
    expect(await busyOf(colleague.id, BOOKED_DAY)).toEqual(booked);
  });
});
