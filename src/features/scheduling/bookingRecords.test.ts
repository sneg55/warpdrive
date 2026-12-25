import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { activities, dealParticipants, deals } from "@/db/schema";
import { makeTestDb, type TestDb } from "@/test/db";
import { book } from "./book";
import {
  bookingRequest,
  fakeDeps,
  seedLink,
  seedShare,
  startBoss,
} from "./bookingFixtures.test-helpers";
import { resolveBookingRecords } from "./bookingRecords";
import { signal, typeId } from "./linkFixtures.test-helpers";
import { recordFixtures } from "./recordFixtures.test-helpers";

let h: TestDb;
let queue: Awaited<ReturnType<typeof startBoss>>;
let meeting: string;
let seed: Awaited<ReturnType<typeof recordFixtures>>;

beforeAll(async () => {
  h = await makeTestDb();
  queue = await startBoss(h.url);
  meeting = await typeId(h.db);
  seed = await recordFixtures(h.db);
}, 60_000);
afterAll(async () => {
  await queue.stop();
  await h.close();
});

let emails = 0;
const freshEmail = () => `person${++emails}@x.com`;

async function resolve(
  host: Awaited<ReturnType<typeof seed.hostActor>>,
  a: { email: string; dealId?: string; personId?: string },
) {
  const target = { dealId: null, personId: null, ...a };
  return h.db.transaction((tx) => resolveBookingRecords(tx, host, target, signal));
}

describe("resolveBookingRecords: the person", () => {
  it("takes the newest visible match, ignoring case and spaces", async () => {
    const host = await seed.hostActor();
    const made = (year: number, patch = {}) =>
      seed.withEmail("jane@x.com", host.id, { createdAt: new Date(`${year}-01-01`), ...patch });
    await made(2020);
    const newest = await made(2021);
    await made(2022, { deletedAt: new Date() });

    expect((await resolve(host, { email: " Jane@X.com " })).personId).toBe(newest);
  });

  it.each(["contact", "participant"])("prefers the match who is the deal's %s", async (how) => {
    const host = await seed.hostActor();
    const email = freshEmail();
    const onDeal = await seed.withEmail(email, host.id, { createdAt: new Date("2020-01-01") });
    await seed.withEmail(email, host.id, { createdAt: new Date("2021-01-01") });
    const dealId = await seed.deal(host.id, how === "contact" ? { personId: onDeal } : {});
    if (how === "participant") {
      await h.db.insert(dealParticipants).values({ dealId, personId: onDeal });
    }

    expect((await resolve(host, { email, dealId })).personId).toBe(onDeal);
  });

  it("skips a hidden match", async () => {
    const host = await seed.hostActor();
    const email = freshEmail();
    const seen = await seed.withEmail(email, host.id, { createdAt: new Date("2020-01-01") });
    await seed.withEmail(email, seed.stranger, {
      ...seed.hidden,
      createdAt: new Date("2021-01-01"),
    });

    expect((await resolve(host, { email })).personId).toBe(seen);
  });

  it("prefers a match by email to the share's person", async () => {
    const host = await seed.hostActor();
    const email = freshEmail();
    const matched = await seed.withEmail(email, host.id);
    const shared = await seed.person({ ownerId: host.id });

    expect((await resolve(host, { email, personId: shared })).personId).toBe(matched);
  });

  it("uses the share's person when no email matches, if still visible", async () => {
    const host = await seed.hostActor();
    const shared = await seed.person({ ownerId: host.id });
    const unseen = await seed.person(seed.hidden);
    const gone = await seed.person({ ownerId: host.id, deletedAt: new Date() });
    const personFor = async (personId: string) =>
      (await resolve(host, { email: freshEmail(), personId })).personId;

    expect(await personFor(shared)).toBe(shared);
    expect(await personFor(unseen)).toBeNull();
    expect(await personFor(gone)).toBeNull();
  });
});

describe("resolveBookingRecords: the deal and organization", () => {
  it.each([
    ["archived", { archivedAt: new Date() }],
    ["deleted", { deletedAt: new Date() }],
    ["hidden", { visibilityLevel: "owner" as const }],
  ])("drops a deal that is %s, with its organization", async (name, patch) => {
    const host = await seed.hostActor();
    const orgId = await seed.org(host.id);
    const owner = name === "hidden" ? seed.stranger : host.id;
    const dealId = await seed.deal(owner, { orgId, ...patch });

    expect(await resolve(host, { email: freshEmail(), dealId })).toEqual({
      dealId: null,
      personId: null,
      orgId: null,
    });
  });

  it("takes the person's organization before the deal's", async () => {
    const host = await seed.hostActor();
    const email = freshEmail();
    const own = await seed.org(host.id);
    const dealId = await seed.deal(host.id, { orgId: await seed.org(host.id) });
    await seed.withEmail(email, host.id, { orgId: own });

    expect(await resolve(host, { email, dealId })).toMatchObject({ dealId, orgId: own });
  });

  it("falls back to the deal's organization", async () => {
    const host = await seed.hostActor();
    const orgId = await seed.org(host.id);
    const dealId = await seed.deal(host.id, { orgId });

    expect(await resolve(host, { email: freshEmail(), dealId })).toMatchObject({ orgId });
  });

  it("leaves off an organization the host cannot see", async () => {
    const host = await seed.hostActor();
    const email = freshEmail();
    const orgId = await seed.org(seed.stranger, seed.hidden);
    const personId = await seed.withEmail(email, host.id, { orgId });

    expect(await resolve(host, { email })).toEqual({ dealId: null, personId, orgId: null });
  });
});

describe("book attaches the records", () => {
  async function bookFromShare(dealPatch: Partial<typeof deals.$inferInsert>) {
    const host = await seed.hostActor();
    const orgId = await seed.org(host.id);
    const personId = await seed.withEmail("jane@x.com", host.id, { orgId });
    const dealId = await seed.deal(host.id, dealPatch);
    const { link } = await seedLink(h.db, { ownerId: host.id, activityTypeId: meeting });
    const share = await seedShare(h.db, link.id, { dealId });
    const request = bookingRequest({ email: " Jane@X.com " });
    const r = await book(h.db, fakeDeps().deps, share.token, request, signal);
    return { r, dealId, personId, orgId };
  }

  it("links the deal, person and organization and dates the deal", async () => {
    const { r, dealId, personId, orgId } = await bookFromShare({});

    expect(r).toMatchObject({ ok: true, value: { activity: { dealId, personId, orgId } } });
    const rows = await h.db.select().from(deals);
    expect(rows.find((row) => row.id === dealId)?.nextActivityAt).toEqual(
      new Date(bookingRequest().start),
    );
  });

  it("still books when the shared deal is archived", async () => {
    const { r, dealId } = await bookFromShare({ archivedAt: new Date() });

    expect(r).toMatchObject({ ok: true, value: { activity: { dealId: null } } });
    const rows = await h.db.select().from(activities);
    expect(rows.filter((row) => row.dealId === dealId)).toEqual([]);
  });
});
