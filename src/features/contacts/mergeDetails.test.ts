import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import type { Db } from "@/db/client";
import { labels, organizations, orgLabels, persons } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb } from "@/test/db";
import { someoneWaitsForALock } from "@/test/lockWaits";
import { mergeOrgs, mergePersons } from "./merge";
import { adminActor, type MergeActor, regularActor } from "./mergeTestActors";
import { createOrg, getOrg, listOrgs, updateOrg } from "./orgsRepo";
import { getPerson, updatePerson } from "./personsRepo";

const signal = new AbortController().signal;

type OrgValues = Partial<typeof organizations.$inferInsert>;
type PersonValues = Partial<typeof persons.$inferInsert>;

async function seedOrg(db: Db, ownerId: string, values: OrgValues): Promise<string> {
  const [row] = await db
    .insert(organizations)
    .values({ name: "Acme", ownerId, visibilityLevel: "all", ...values })
    .returning({ id: organizations.id });
  if (row === undefined) throw new Error("org seed failed");
  return row.id;
}

async function seedPerson(db: Db, ownerId: string, values: PersonValues): Promise<string> {
  const [row] = await db
    .insert(persons)
    .values({ name: "Jane Roe", ownerId, visibilityLevel: "all", ...values })
    .returning({ id: persons.id });
  if (row === undefined) throw new Error("person seed failed");
  return row.id;
}

async function orgAfterMerge(db: Db, actor: MergeActor, kept: OrgValues, merged: OrgValues) {
  const survivorId = await seedOrg(db, actor.id, kept);
  const mergedId = await seedOrg(db, actor.id, { name: "Acme Inc", ...merged });
  const result = await mergeOrgs(db, actor, { survivorId, mergedId, fieldChoices: {} }, signal);
  expect(result.ok).toBe(true);
  const after = await getOrg(db, actor, survivorId, signal);
  if (after.ok === false) throw after.error;
  return after.value;
}

async function personAfterMerge(
  db: Db,
  actor: MergeActor,
  kept: PersonValues,
  merged: PersonValues,
) {
  const survivorId = await seedPerson(db, actor.id, kept);
  const mergedId = await seedPerson(db, actor.id, { name: "J. Roe", ...merged });
  const result = await mergePersons(db, actor, { survivorId, mergedId, fieldChoices: {} }, signal);
  expect(result.ok).toBe(true);
  const after = await getPerson(db, actor, survivorId, signal);
  if (after.ok === false) throw after.error;
  return after.value;
}

const OSLO = { street: "Storgata 1", city: "Oslo", country: "Norway", lat: 59.91, lng: 10.75 };

const FULL_ORG = {
  address: OSLO,
  domain: "acme.com",
  industry: "Software",
  employeeCount: 120,
  annualRevenue: "5000000.00",
  linkedinUrl: "https://www.linkedin.com/company/acme",
  customFields: { tier: "Gold", regions: ["emea"] },
};

it("fills an empty organization with what only the merged one had", async () => {
  await withTestDb(async (db) => {
    const actor = adminActor((await seedUser(db)).id);
    const after = await orgAfterMerge(db, actor, {}, FULL_ORG);
    expect(after).toMatchObject({ ...FULL_ORG, name: "Acme" });
  });
});

it("never replaces a value the surviving organization has, zero included", async () => {
  await withTestDb(async (db) => {
    const actor = adminActor((await seedUser(db)).id);
    const other = await seedUser(db);
    const kept = {
      address: { city: "Bergen" },
      domain: "acme.example",
      industry: "Retail",
      employeeCount: 0,
      annualRevenue: "0.00",
      linkedinUrl: "https://www.linkedin.com/company/kept",
    };
    const after = await orgAfterMerge(
      db,
      actor,
      { ...kept, customFields: { tier: "Silver", seats: 0 } },
      {
        ...FULL_ORG,
        customFields: { tier: "Gold", seats: 50, region: "EMEA" },
        ownerId: other.id,
        visibilityLevel: "owner",
        visibleToUserIds: [other.id],
      },
    );
    expect(after).toMatchObject({
      ...kept,
      name: "Acme",
      ownerId: actor.id,
      visibilityLevel: "all",
      visibleToUserIds: [],
    });
    expect(after.address).toEqual({ city: "Bergen" });
    expect(after.customFields).toEqual({ tier: "Silver", seats: 0, region: "EMEA" });
  });
});

it("treats a cleared address, text or list as empty", async () => {
  await withTestDb(async (db) => {
    const actor = adminActor((await seedUser(db)).id);
    const cleared = { address: {}, domain: "", customFields: { tier: "", regions: [] } };
    const after = await orgAfterMerge(db, actor, cleared, FULL_ORG);
    expect(after).toMatchObject(FULL_ORG);
    expect(after.address).toEqual(OSLO);
  });
});

it("does not blank a value because the merged organization cleared it", async () => {
  await withTestDb(async (db) => {
    const actor = adminActor((await seedUser(db)).id);
    const cleared = { address: {}, domain: "", customFields: { tier: "", regions: [] } };
    const after = await orgAfterMerge(db, actor, FULL_ORG, cleared);
    expect(after).toMatchObject(FULL_ORG);
  });
});

it("does not make a record refer to itself through a custom field", async () => {
  await withTestDb(async (db) => {
    const actor = adminActor((await seedUser(db)).id);
    const survivorId = await seedOrg(db, actor.id, {});
    const mergedId = await seedOrg(db, actor.id, {
      name: "Acme Inc",
      customFields: { parent_org: survivorId, tier: "Gold" },
    });
    const args = { survivorId, mergedId, fieldChoices: {} };
    const result = await mergeOrgs(db, actor, args, signal);
    expect(result).toMatchObject({ ok: true, value: { customFields: { tier: "Gold" } } });
    if (result.ok) expect(result.value.customFields).not.toHaveProperty("parent_org");
  });
});

it("finds the survivor by a label only the merged organization had", async () => {
  await withTestDb(async (db) => {
    const actor = adminActor((await seedUser(db)).id);
    const create = async (name: string, names: string[]): Promise<string> => {
      const created = await createOrg(
        db,
        actor,
        { name, address: null, customFields: {}, labels: names },
        signal,
      );
      if (created.ok === false) throw created.error;
      return created.value.id;
    };
    const survivorId = await create("Acme", ["VIP"]);
    const mergedId = await create("Acme Inc", ["Vip", "Do not contact"]);

    const result = await mergeOrgs(db, actor, { survivorId, mergedId, fieldChoices: {} }, signal);
    expect(result).toMatchObject({ ok: true, value: { labels: ["VIP", "Do not contact"] } });

    const filter = {
      combinator: "and" as const,
      conditions: [{ field: "labels", op: "eq" as const, value: "Do not contact" }],
    };
    const listed = await listOrgs(db, actor, { offset: 0, limit: 10, filter }, signal);
    expect(listed.rows.map((row) => row.id)).toEqual([survivorId]);

    const linked = await db
      .select({ name: labels.name })
      .from(orgLabels)
      .innerJoin(labels, eq(labels.id, orgLabels.labelId))
      .where(eq(orgLabels.orgId, survivorId));
    expect(linked.map((row) => row.name).sort()).toEqual(["Do not contact", "VIP"]);
  });
});

it("keeps a domain that someone saves on the survivor while the merge runs", async () => {
  const h = await makeTestDb();
  try {
    const actor = adminActor((await seedUser(h.db)).id);
    const survivorId = await seedOrg(h.db, actor.id, {});
    const mergedId = await seedOrg(h.db, actor.id, { name: "Acme Inc", domain: "acme.com" });
    const args = { survivorId, mergedId, fieldChoices: {} };

    const { merging } = await h.db.transaction(async (tx) => {
      await updateOrg(tx, actor, { id: survivorId, domain: "typed.example" }, signal);
      const started = mergeOrgs(h.db, actor, args, signal);
      await someoneWaitsForALock(h.pool);
      return { merging: started };
    });

    expect(await merging).toMatchObject({ ok: true, value: { domain: "typed.example" } });
  } finally {
    await h.close();
  }
});

it("keeps an email and an organization that someone saves on the survivor while the merge runs", async () => {
  const h = await makeTestDb();
  try {
    const actor = adminActor((await seedUser(h.db)).id);
    const typed = await seedOrg(h.db, actor.id, {});
    const other = await seedOrg(h.db, actor.id, { name: "Globex" });
    const survivorId = await seedPerson(h.db, actor.id, {});
    const mergedId = await seedPerson(h.db, actor.id, { name: "J. Roe", orgId: other });
    const emails = [{ label: "work", value: "jane@acme.com", primary: true }];
    const args = { survivorId, mergedId, fieldChoices: {} };

    const { merging } = await h.db.transaction(async (tx) => {
      await updatePerson(tx, actor, { id: survivorId, emails, orgId: typed }, signal);
      const started = mergePersons(h.db, actor, args, signal);
      await someoneWaitsForALock(h.pool);
      return { merging: started };
    });

    expect(await merging).toMatchObject({ ok: true, value: { emails, orgId: typed } });
  } finally {
    await h.close();
  }
});

it("fills a person's organization, custom fields and labels, and keeps the name as it was", async () => {
  await withTestDb(async (db) => {
    const actor = adminActor((await seedUser(db)).id);
    const orgId = await seedOrg(db, actor.id, {});
    const after = await personAfterMerge(
      db,
      actor,
      { firstName: "Jane", customFields: { role: "Buyer" }, labels: ["VIP"] },
      {
        firstName: "J.",
        lastName: "Roe",
        orgId,
        customFields: { role: "User", email_consent: "No" },
        labels: ["Do not contact"],
      },
    );
    expect(after).toMatchObject({
      name: "Jane Roe",
      firstName: "Jane",
      lastName: null,
      orgId,
      labels: ["VIP", "Do not contact"],
    });
    expect(after.customFields).toEqual({ role: "Buyer", email_consent: "No" });
  });
});

it("leaves a person in the organization they already have", async () => {
  await withTestDb(async (db) => {
    const actor = adminActor((await seedUser(db)).id);
    const own = await seedOrg(db, actor.id, {});
    const other = await seedOrg(db, actor.id, { name: "Globex" });
    const after = await personAfterMerge(db, actor, { orgId: own }, { orgId: other });
    expect(after.orgId).toBe(own);
  });
});

it("does not link a person to a deleted organization", async () => {
  await withTestDb(async (db) => {
    const actor = adminActor((await seedUser(db)).id);
    const orgId = await seedOrg(db, actor.id, { deletedAt: new Date() });
    const after = await personAfterMerge(db, actor, {}, { orgId });
    expect(after.orgId).toBeNull();
  });
});

it("does not link a person to an organization the merging user cannot see", async () => {
  await withTestDb(async (db) => {
    const colleague = await seedUser(db);
    const actor: MergeActor = {
      ...regularActor((await seedUser(db)).id),
      flags: new Set(["contact.merge_own"]),
    };
    const orgId = await seedOrg(db, colleague.id, { visibilityLevel: "owner" });
    const after = await personAfterMerge(db, actor, {}, { orgId });
    expect(after.orgId).toBeNull();
  });
});
