import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { CALENDAR_SCOPES } from "@/constants/scheduling";
import { activityTypes, userPreferences } from "@/db/schema";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb } from "@/test/db";
import {
  actorFor,
  connectCalendar,
  generalInput,
  inDays,
  seedOwner,
  signal,
  specificInput,
  typeId,
} from "./linkFixtures.test-helpers";
import { createLink } from "./linksRepo";

let h: Awaited<ReturnType<typeof makeTestDb>>;
let meeting: string;

beforeAll(async () => {
  h = await makeTestDb();
  meeting = await typeId(h.db);
}, 60_000);
afterAll(async () => {
  await h.close();
});

const refused = (id: string) => ({ ok: false, error: { id } });

describe("createLink", () => {
  it("stores a general link for the actor", async () => {
    const owner = await seedOwner(h.db);
    const made = await createLink(h.db, owner, generalInput(meeting), signal);
    expect(made).toMatchObject({
      ok: true,
      value: { ownerId: owner.id, timeZone: "Europe/Berlin", offeredStarts: null },
    });
  });

  it("gives a specific link the owner's saved zone, or UTC", async () => {
    const saved = await seedOwner(h.db);
    await h.db.insert(userPreferences).values({ userId: saved.id, timezone: "Asia/Tokyo" });
    const without = await seedOwner(h.db);

    expect(await createLink(h.db, saved, specificInput(meeting), signal)).toMatchObject({
      value: { timeZone: "Asia/Tokyo", weeklyHours: null },
    });
    expect(await createLink(h.db, without, specificInput(meeting), signal)).toMatchObject({
      value: { timeZone: "UTC" },
    });
  });

  it("answers invalid input with an id instead of throwing", async () => {
    const owner = await seedOwner(h.db);
    const bad = { ...generalInput(meeting), durationMinutes: 0 };
    expect(await createLink(h.db, owner, bad, signal)).toMatchObject(
      refused(ERROR_IDS.SCHED_INPUT_INVALID),
    );
  });

  it("refuses an offered start in the past", async () => {
    const owner = await seedOwner(h.db);
    const input = specificInput(meeting, [inDays(1), inDays(-1)]);
    expect(await createLink(h.db, owner, input, signal)).toMatchObject(
      refused(ERROR_IDS.SCHED_INPUT_INVALID),
    );
  });

  it("needs permission to create activities", async () => {
    const owner = await seedOwner(h.db);
    const made = await createLink(h.db, actorFor(owner.id, []), generalInput(meeting), signal);
    expect(made).toMatchObject(refused(ERROR_IDS.PERM_DENIED));
  });

  it("refuses an archived or unknown activity type", async () => {
    const owner = await seedOwner(h.db);
    const call = await typeId(h.db, "call");
    await h.db
      .update(activityTypes)
      .set({ archivedAt: new Date() })
      .where(eq(activityTypes.id, call));

    for (const type of [call, "00000000-0000-4000-8000-000000000009"]) {
      expect(await createLink(h.db, owner, generalInput(type), signal)).toMatchObject(
        refused(ERROR_IDS.ACTIVITY_TYPE_INVALID),
      );
    }
  });

  it("needs a connected calendar with both permissions", async () => {
    const user = await seedUser(h.db);
    const actor = actorFor(user.id);
    expect(await createLink(h.db, actor, generalInput(meeting), signal)).toMatchObject(
      refused(ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED),
    );
    await connectCalendar(h.db, user.id);
    expect((await createLink(h.db, actor, generalInput(meeting), signal)).ok).toBe(true);
  });

  it("refuses a Gmail mailbox that granted only one calendar permission", async () => {
    const user = await seedUser(h.db);
    await connectCalendar(h.db, user.id, [CALENDAR_SCOPES[0]]);
    expect(await createLink(h.db, actorFor(user.id), generalInput(meeting), signal)).toMatchObject(
      refused(ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED),
    );
  });
});
