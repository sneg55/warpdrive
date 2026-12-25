import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { env } from "@/config/env";
import { ERROR_IDS } from "@/constants/errorIds";
import { SHARE_CODE_CHARS } from "@/constants/scheduling";
import { deals, persons, schedulingShares, users } from "@/db/schema";
import { seedPipelineWithStages } from "@/db/testing/factories";
import type { PermSetUser } from "@/features/permissions/effective";
import { makeTestDb } from "@/test/db";
import { generalInput, seedOwner, signal, typeId } from "./linkFixtures.test-helpers";
import { createLink, deleteLink } from "./linksRepo";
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

const refused = (id: string) => ({ ok: false, error: { id } });

async function ownerWithLink() {
  const owner = await seedOwner(h.db);
  const link = await createLink(h.db, owner, generalInput(meeting), signal);
  if (!link.ok) throw new Error(link.error.id);
  return { owner, linkId: link.value.id };
}

async function seedDeal(ownerId: string, level: "all" | "owner" = "all") {
  const p = await seedPipelineWithStages(h.db, ["A"]);
  const [deal] = await h.db
    .insert(deals)
    .values({
      title: "Deal",
      pipelineId: p.pipeline.id,
      stageId: p.stages[0]?.id ?? "",
      ownerId,
      visibilityLevel: level,
    })
    .returning();
  return deal?.id ?? "";
}

async function seedPerson(ownerId: string, level: "all" | "owner" = "all") {
  const [person] = await h.db
    .insert(persons)
    .values({ name: "Jane", ownerId, visibilityLevel: level })
    .returning();
  return person?.id ?? "";
}

async function url(
  actor: PermSetUser,
  linkId: string,
  record: { dealId?: string; personId?: string } = {},
) {
  const r = await shareLink(
    h.db,
    actor,
    { linkId, dealId: record.dealId ?? null, personId: record.personId ?? null },
    signal,
  );
  if (!r.ok) throw new Error(r.error.id);
  return r.value.url;
}

describe("shareLink", () => {
  it("builds an address from the owner's first name, the meeting name and a code", async () => {
    const { owner, linkId } = await ownerWithLink();
    await h.db.update(users).set({ name: "Jane Example" }).where(eq(users.id, owner.id));
    const made = await url(owner, linkId);
    const [share] = await h.db
      .select()
      .from(schedulingShares)
      .where(eq(schedulingShares.linkId, linkId));
    expect(share?.token).toHaveLength(SHARE_CODE_CHARS);
    expect(made).toBe(`${env.BASE_URL}/book/jane/intro-call-${share?.token}`);
  });

  it("gives a record shared before codes existed a short address and keeps the old one", async () => {
    const { owner, linkId } = await ownerWithLink();
    const dealId = await seedDeal(owner.id);
    const old = newToken();
    await h.db.insert(schedulingShares).values({ linkId, dealId, token: old });

    const made = await url(owner, linkId, { dealId });

    expect(await url(owner, linkId, { dealId })).toBe(made);
    const kept = await h.db
      .select({ token: schedulingShares.token })
      .from(schedulingShares)
      .where(eq(schedulingShares.dealId, dealId));
    expect(kept.map((share) => share.token).sort()).toEqual(
      [old, made.slice(-SHARE_CODE_CHARS)].sort(),
    );
  });

  it("gives one URL per record and a different one for each", async () => {
    const { owner, linkId } = await ownerWithLink();
    const dealId = await seedDeal(owner.id);
    const personId = await seedPerson(owner.id);
    const records = [{}, { dealId }, { personId }, { dealId, personId }];
    const first: string[] = [];
    for (const record of records) first.push(await url(owner, linkId, record));
    const again: string[] = [];
    for (const record of records) again.push(await url(owner, linkId, record));

    expect(again).toEqual(first);
    expect(new Set(first).size).toBe(4);
  });

  it("refuses a deal or person the actor cannot see", async () => {
    const { owner, linkId } = await ownerWithLink();
    const other = await seedOwner(h.db);
    const dealId = await seedDeal(other.id, "owner");
    const personId = await seedPerson(other.id, "owner");

    expect(await shareLink(h.db, owner, { linkId, dealId, personId: null }, signal)).toMatchObject(
      refused(ERROR_IDS.DEAL_NOT_FOUND),
    );
    expect(await shareLink(h.db, owner, { linkId, dealId: null, personId }, signal)).toMatchObject(
      refused(ERROR_IDS.CONTACT_NOT_FOUND),
    );
    expect(
      await h.db.select().from(schedulingShares).where(eq(schedulingShares.linkId, linkId)),
    ).toMatchObject([{ dealId: null, personId: null }]);
  });

  it("refuses another user's link and a deleted one", async () => {
    const { owner, linkId } = await ownerWithLink();
    const other = await seedOwner(h.db);
    const plain = { linkId, dealId: null, personId: null };
    const notFound = refused(ERROR_IDS.SCHED_LINK_NOT_FOUND);

    expect(await shareLink(h.db, other, plain, signal)).toMatchObject(notFound);
    await deleteLink(h.db, owner, linkId, signal);
    expect(await shareLink(h.db, owner, plain, signal)).toMatchObject(notFound);
  });
});
