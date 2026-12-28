import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { organizations, persons } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { LABELS_PER_ENTITY_MAX } from "@/features/labels/labelsSchema";
import { mergeOrgs, mergePersons } from "./merge";
import { adminActor } from "./mergeTestActors";

const signal = new AbortController().signal;

const labelNames = (prefix: string, count: number): string[] =>
  Array.from({ length: count }, (_, index) => `${prefix} ${index}`);

const SURVIVOR_LABELS = labelNames("Kept", LABELS_PER_ENTITY_MAX - 1);

async function seedOrgPair(db: Db, ownerId: string, mergedLabels: string[]) {
  const shared = { ownerId, visibilityLevel: "all" as const };
  const [survivor, merged] = await db
    .insert(organizations)
    .values([
      { ...shared, name: "Acme", labels: SURVIVOR_LABELS },
      { ...shared, name: "Acme Inc", labels: mergedLabels },
    ])
    .returning({ id: organizations.id });
  if (survivor === undefined || merged === undefined) throw new Error("org seed failed");
  return { survivorId: survivor.id, mergedId: merged.id, fieldChoices: {} };
}

async function seedPersonPair(db: Db, ownerId: string, mergedLabels: string[]) {
  const shared = { ownerId, visibilityLevel: "all" as const };
  const [survivor, merged] = await db
    .insert(persons)
    .values([
      { ...shared, name: "Jane Roe", labels: SURVIVOR_LABELS },
      { ...shared, name: "J. Roe", labels: mergedLabels },
    ])
    .returning({ id: persons.id });
  if (survivor === undefined || merged === undefined) throw new Error("person seed failed");
  return { survivorId: survivor.id, mergedId: merged.id, fieldChoices: {} };
}

it("refuses to merge organizations with too many labels between them, and changes nothing", async () => {
  await withTestDb(async (db) => {
    const actor = adminActor((await seedUser(db)).id);
    const args = await seedOrgPair(db, actor.id, ["Extra 1", "Extra 2"]);
    await db
      .insert(persons)
      .values({ name: "Jane", ownerId: actor.id, visibilityLevel: "all", orgId: args.mergedId });

    const result = await mergeOrgs(db, actor, args, signal);

    expect(result).toMatchObject({ ok: false, error: { id: ERROR_IDS.CONTACT_MERGE_LABEL_LIMIT } });
    const [merged] = await db
      .select()
      .from(organizations)
      .where(eq(organizations.id, args.mergedId));
    const [linked] = await db.select().from(persons).where(eq(persons.name, "Jane"));
    expect(merged?.deletedAt).toBeNull();
    expect(linked?.orgId).toBe(args.mergedId);
  });
});

it("refuses to merge people with too many labels between them, and changes nothing", async () => {
  await withTestDb(async (db) => {
    const actor = adminActor((await seedUser(db)).id);
    const args = await seedPersonPair(db, actor.id, ["Extra 1", "Extra 2"]);

    const result = await mergePersons(db, actor, args, signal);

    expect(result).toMatchObject({ ok: false, error: { id: ERROR_IDS.CONTACT_MERGE_LABEL_LIMIT } });
    const [survivor] = await db.select().from(persons).where(eq(persons.id, args.survivorId));
    const [merged] = await db.select().from(persons).where(eq(persons.id, args.mergedId));
    expect(survivor?.labels).toEqual(SURVIVOR_LABELS);
    expect(merged?.deletedAt).toBeNull();
  });
});

it("merges up to the limit, counting a label both records have once", async () => {
  await withTestDb(async (db) => {
    const actor = adminActor((await seedUser(db)).id);
    const args = await seedOrgPair(db, actor.id, ["kept 0", "Extra 1"]);

    const result = await mergeOrgs(db, actor, args, signal);

    expect(result).toMatchObject({ ok: true, value: { labels: [...SURVIVOR_LABELS, "Extra 1"] } });
  });
});
