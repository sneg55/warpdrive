import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { activityTypes, persons, schedulingLinks, schedulingShares } from "@/db/schema";
import type { PermSetUser } from "@/features/permissions/effective";
import { makeTestDb } from "@/test/db";
import {
  generalInput,
  inDays,
  insertBooking,
  seedOwner,
  signal,
  specificInput,
  typeId,
} from "./linkFixtures.test-helpers";
import { listLinks } from "./linkList";
import { createLink, getLink } from "./linksRepo";
import type { LinkInput } from "./schemas";
import { shareLink } from "./sharesRepo";
import { newToken } from "./token";

let h: Awaited<ReturnType<typeof makeTestDb>>;
let meeting: string;

beforeAll(async () => {
  h = await makeTestDb();
  meeting = await typeId(h.db);
}, 60_000);
afterAll(async () => {
  await h.close();
});

async function made(owner: PermSetUser, input: LinkInput) {
  const r = await createLink(h.db, owner, input, signal);
  if (!r.ok) throw new Error(r.error.id);
  return r.value;
}

async function plainUrl(owner: PermSetUser, linkId: string) {
  const r = await shareLink(h.db, owner, { linkId, dealId: null, personId: null }, signal);
  if (!r.ok) throw new Error(r.error.id);
  return r.value.url;
}

async function book(
  linkId: string,
  hostId: string,
  startsAt: string,
  status: "booked" | "cancelled",
) {
  await insertBooking(h.db, {
    linkId,
    hostId,
    typeId: meeting,
    dueAt: new Date(startsAt),
    status,
  });
}

describe("listLinks and getLink", () => {
  it("summarises each kind, oldest first", async () => {
    const owner = await seedOwner(h.db);
    const general = await made(owner, generalInput(meeting));
    const specific = await made(owner, specificInput(meeting, [inDays(1), inDays(2)]));

    expect(await listLinks(h.db, owner.id, signal)).toEqual([
      {
        id: general.id,
        kind: "general",
        meetingName: "Intro call",
        durationMinutes: 30,
        videoMode: "google_meet",
        hoursSummary: "Mon 09:00-17:00",
        timeZone: "Europe/Berlin",
        offeredCount: null,
        openCount: null,
        bookedFor: null,
        url: await plainUrl(owner, general.id),
      },
      {
        id: specific.id,
        kind: "specific",
        meetingName: "Pricing review",
        durationMinutes: 30,
        videoMode: "google_meet",
        hoursSummary: null,
        timeZone: null,
        offeredCount: 2,
        openCount: 2,
        bookedFor: null,
        url: await plainUrl(owner, specific.id),
      },
    ]);
  });

  it("counts only the offered starts still ahead", async () => {
    const owner = await seedOwner(h.db);
    const link = await made(owner, specificInput(meeting));
    await h.db
      .update(schedulingLinks)
      .set({ offeredStarts: [inDays(-2), inDays(-1), inDays(1)] })
      .where(eq(schedulingLinks.id, link.id));
    const [item] = await listLinks(h.db, owner.id, signal);
    expect(item).toMatchObject({ offeredCount: 3, openCount: 1 });
  });

  it("gives the oldest plain URL with a code, never one that carries a record", async () => {
    const owner = await seedOwner(h.db);
    const link = await made(owner, generalInput(meeting));
    const [person] = await h.db
      .insert(persons)
      .values({ name: "Jane", ownerId: owner.id, visibilityLevel: "all" })
      .returning();
    await h.db.insert(schedulingShares).values([
      {
        linkId: link.id,
        token: "janesharex",
        personId: person?.id ?? "",
        createdAt: new Date(inDays(-2)),
      },
      { linkId: link.id, token: newToken(), createdAt: new Date(inDays(-2)) },
      { linkId: link.id, token: "ratherxmdx", createdAt: new Date(inDays(-1)) },
    ]);
    const [item] = await listLinks(h.db, owner.id, signal);
    expect(item?.url).toMatch(/\/intro-call-ratherxmdx$/);
    expect(item?.url).toBe(await plainUrl(owner, link.id));
  });

  it("shows when a specific link's active booking starts, not a cancelled one", async () => {
    const owner = await seedOwner(h.db);
    const link = await made(owner, specificInput(meeting));
    await book(link.id, owner.id, "2030-01-01T10:00:00.000Z", "cancelled");
    expect((await listLinks(h.db, owner.id, signal))[0]?.bookedFor).toBeNull();
    await book(link.id, owner.id, "2030-01-05T10:00:00.000Z", "booked");
    expect((await listLinks(h.db, owner.id, signal))[0]?.bookedFor).toBe(
      "2030-01-05T10:00:00.000Z",
    );
  });

  it("does not call a general link booked", async () => {
    const owner = await seedOwner(h.db);
    const link = await made(owner, generalInput(meeting));
    await book(link.id, owner.id, "2030-01-05T10:00:00.000Z", "booked");
    const list = await listLinks(h.db, owner.id, signal);
    expect(list).toHaveLength(1);
    expect(list[0]?.bookedFor).toBeNull();
  });

  it("gives the editor the parsed lists and hours", async () => {
    const owner = await seedOwner(h.db);
    const inviteeFields = [{ id: "size", label: "Company size", required: true }];
    const link = await made(owner, { ...generalInput(meeting), inviteeFields });
    expect(await getLink(h.db, owner.id, link.id, signal)).toMatchObject({
      ok: true,
      value: {
        id: link.id,
        activityTypeId: meeting,
        inviteeFields,
        weeklyHours: generalInput(meeting).weeklyHours,
        offeredStarts: null,
        activityTypeArchived: false,
      },
    });
  });

  it("says when the link's activity type has been archived", async () => {
    const owner = await seedOwner(h.db);
    const lunch = await typeId(h.db, "lunch");
    const link = await made(owner, generalInput(lunch));
    await h.db
      .update(activityTypes)
      .set({ archivedAt: new Date() })
      .where(eq(activityTypes.id, lunch));
    expect(await getLink(h.db, owner.id, link.id, signal)).toMatchObject({
      value: { activityTypeId: lunch, activityTypeArchived: true },
    });
  });
});
