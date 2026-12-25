import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { makeTestDb, type TestDb } from "@/test/db";
import {
  activities,
  activityTypes,
  deals,
  persons,
  schedulingBookings,
  schedulingLinks,
  schedulingShares,
} from "./index";

type NewLink = typeof schedulingLinks.$inferInsert;
type NewBooking = typeof schedulingBookings.$inferInsert;

let h: TestDb;
let ownerId: string;
let typeId: string;
let linkId: string;
let shareId: string;
let serial = 0;

const next = () => `value-${++serial}`;

function linkValues(overrides: Partial<NewLink> = {}): NewLink {
  return {
    ownerId,
    kind: "general",
    meetingName: "Intro call",
    activityTypeId: typeId,
    timeZone: "Europe/Berlin",
    weeklyHours: { "1": [], "2": [], "3": [], "4": [], "5": [], "6": [], "7": [] },
    ...overrides,
  };
}

async function bookingValues(overrides: Partial<NewBooking> = {}): Promise<NewBooking> {
  const [activity] = await h.db
    .insert(activities)
    .values({ typeId, subject: "Meeting", ownerId, assigneeId: ownerId })
    .returning();
  return {
    linkId,
    shareId,
    hostId: ownerId,
    activityId: activity!.id,
    inviteeName: "Jane",
    inviteeEmail: "jane@example.com",
    inviteeTimeZone: "UTC",
    meetingName: "Intro call",
    durationMinutes: 30,
    videoMode: "none",
    manageToken: next(),
    idempotencyKey: next(),
    googleEventId: next(),
    ...overrides,
  };
}

const violates = (constraint: string) => ({ cause: { constraint } });

beforeAll(async () => {
  h = await makeTestDb();
  ownerId = (await seedUser(h.db)).id;
  const [type] = await h.db.select().from(activityTypes).where(eq(activityTypes.key, "meeting"));
  typeId = type!.id;
  const [link] = await h.db.insert(schedulingLinks).values(linkValues()).returning();
  linkId = link!.id;
  const [share] = await h.db.insert(schedulingShares).values({ linkId, token: next() }).returning();
  shareId = share!.id;
});
afterAll(async () => {
  await h.close();
});

describe("scheduling_links checks", () => {
  it("rejects a fixed_url link without video_url", async () => {
    const insert = h.db.insert(schedulingLinks).values(linkValues({ videoMode: "fixed_url" }));

    await expect(insert).rejects.toMatchObject(violates("scheduling_link_fixed_url_has_url"));
    await h.db
      .insert(schedulingLinks)
      .values(linkValues({ videoMode: "fixed_url", videoUrl: "https://example.com/room" }));
  });

  it("rejects a specific link without offered_starts", async () => {
    const values = linkValues({ kind: "specific", weeklyHours: null });
    const insert = h.db.insert(schedulingLinks).values(values);

    await expect(insert).rejects.toMatchObject(violates("scheduling_link_specific_has_starts"));
    await h.db
      .insert(schedulingLinks)
      .values({ ...values, offeredStarts: ["2027-01-05T09:00:00.000Z"] });
  });

  it("rejects a general link without weekly_hours", async () => {
    const insert = h.db.insert(schedulingLinks).values(linkValues({ weeklyHours: null }));

    await expect(insert).rejects.toMatchObject(violates("scheduling_link_general_has_hours"));
  });
});

describe("scheduling_bookings uniqueness", () => {
  it.each([
    ["activityId", "scheduling_bookings_activity_id_unique"],
    ["manageToken", "scheduling_bookings_manage_token_unique"],
    ["idempotencyKey", "scheduling_bookings_idempotency_key_unique"],
  ] as const)("refuses a second booking with the same %s", async (key, constraint) => {
    const [first] = await h.db
      .insert(schedulingBookings)
      .values(await bookingValues())
      .returning();
    const second = await bookingValues({ [key]: first![key] });

    await expect(h.db.insert(schedulingBookings).values(second)).rejects.toMatchObject(
      violates(constraint),
    );
  });
});

describe("scheduling_shares records", () => {
  it("nulls deal_id and person_id when the record is deleted", async () => {
    const { pipeline, stages } = await seedPipelineWithStages(h.db, ["New"]);
    const [deal] = await h.db
      .insert(deals)
      .values({
        title: "Acme",
        pipelineId: pipeline.id,
        stageId: stages[0]!.id,
        ownerId,
        visibilityLevel: "all",
      })
      .returning();
    const [person] = await h.db
      .insert(persons)
      .values({ name: "Jane", ownerId, visibilityLevel: "all" })
      .returning();
    const [share] = await h.db
      .insert(schedulingShares)
      .values({ linkId, token: next(), dealId: deal!.id, personId: person!.id })
      .returning();

    await h.db.delete(deals).where(eq(deals.id, deal!.id));
    await h.db.delete(persons).where(eq(persons.id, person!.id));

    const [after] = await h.db
      .select()
      .from(schedulingShares)
      .where(eq(schedulingShares.id, share!.id));
    expect(after).toMatchObject({ dealId: null, personId: null });
  });
});
