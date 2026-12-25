import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { activities } from "@/db/schema";
import { seedUser } from "@/db/testing/factories";
import { listActivitiesForEntity } from "@/features/activities/forEntity";
import { makeTestDb, type TestDb } from "@/test/db";
import { book } from "./book";
import {
  bookingRequest,
  fakeDeps,
  seedHost,
  seedLink,
  seedShare,
} from "./bookingFixtures.test-helpers";
import { bookingForActivity } from "./bookingForActivity";
import { actorFor, signal, typeId } from "./linkFixtures.test-helpers";
import { seedDeal } from "./manageFixtures.test-helpers";

let h: TestDb;
let activityTypeId: string;

beforeAll(async () => {
  h = await makeTestDb();
  activityTypeId = await typeId(h.db);
}, 60_000);
afterAll(async () => {
  await h.close();
});

const QUESTIONS = [
  { id: "topic", label: "What would you like to discuss?", required: true },
  { id: "phone", label: "Phone", required: false },
  { id: "size", label: "Team size", required: false },
];

async function answeredMeeting(dealId?: string) {
  const host = await seedHost(h.db);
  const { link } = await seedLink(h.db, {
    ownerId: host.id,
    activityTypeId,
    inviteeFields: QUESTIONS,
  });
  const share = await seedShare(h.db, link.id, { dealId });
  const answers = [
    { fieldId: "size", value: "12 & <growing>" },
    { fieldId: "phone", value: "  " },
    { fieldId: "topic", value: "Renewal terms" },
  ];
  const made = await book(h.db, fakeDeps().deps, share.token, bookingRequest({ answers }), signal);
  if (!made.ok) throw made.error;
  const { id } = made.value.activity;
  const change = (patch: Partial<typeof activities.$inferInsert>) =>
    h.db.update(activities).set(patch).where(eq(activities.id, id));
  const readAs = (userId: string) => bookingForActivity(h.db, actorFor(userId, []), id, signal);
  return { host, change, readAs };
}

describe("what the invitee told the host", () => {
  it("lists the answered questions in the link's order, without the unanswered one", async () => {
    const { host, readAs } = await answeredMeeting();

    expect((await readAs(host.id))?.answers).toEqual([
      { fieldId: "topic", label: "What would you like to discuss?", value: "Renewal terms" },
      { fieldId: "size", label: "Team size", value: "12 & <growing>" },
    ]);
  });

  it("does not depend on the activity's note", async () => {
    const { host, change, readAs } = await answeredMeeting();
    await change({ note: null });

    expect((await readAs(host.id))?.answers).toHaveLength(2);
  });

  it("is hidden from someone who cannot see the activity", async () => {
    const { readAs } = await answeredMeeting();

    expect(await readAs((await seedUser(h.db)).id)).toBeNull();
  });

  it("is left out of a deal's history, whose cards show the note", async () => {
    const dealId = await seedDeal(h.db);
    const { host } = await answeredMeeting(dealId);

    const history = await listActivitiesForEntity(
      h.db,
      actorFor(host.id, []),
      "deal",
      dealId,
      signal,
    );

    expect(history[0]?.booking).toMatchObject({ inviteeName: "Jane Doe" });
    expect(history[0]?.booking).not.toHaveProperty("answers");
  });
});

describe("the video link of a booked meeting", () => {
  it.each([
    ["https://meet.google.com/abc-defg-hij", "https://meet.google.com/abc-defg-hij"],
    ["http://calls.example.com/room", null],
    ["javascript:alert(1)", null],
    [null, null],
  ])("is given for %s as %s", async (videoCallUrl, videoUrl) => {
    const { host, change, readAs } = await answeredMeeting();
    await change({ videoCallUrl });

    expect(await readAs(host.id)).toMatchObject({ videoUrl });
  });
});
