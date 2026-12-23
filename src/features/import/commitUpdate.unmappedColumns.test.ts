import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { organizations, persons } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { createDef, listDefs } from "@/features/custom-fields/defsRepo";
import { commitRow } from "./commit";
import { applyUpdate } from "./commitHelpers";
import { adminActorFor, seedBatchWithRows, type TestDb } from "./pipedriveImport.testHelpers";
import { validateMappedRow } from "./validateMappedRow";

const signal = new AbortController().signal;

const WORK_EMAIL = { label: "Work", value: "keep@a.com", primary: true };
const WORK_PHONE = { label: "Work", value: "+1 555 0100", primary: true };

async function seedTextFields(db: TestDb, target: "person" | "organization"): Promise<void> {
  for (const name of ["Region", "Tier"]) {
    const def = await createDef(db, { targetEntity: target, type: "text", name }, signal);
    if (!def.ok) throw def.error;
  }
}

async function importUpdate(
  db: TestDb,
  userId: string,
  target: "person" | "organization",
  primary: Record<string, unknown>,
): Promise<void> {
  const defs = await listDefs(db, target, {}, signal);
  const validated = validateMappedRow(target, { primary: { customFields: {}, ...primary } }, defs);
  if (!validated.ok) throw new AppError(ERROR_IDS.DB_INVARIANT, "row did not validate", {});
  const { rowIds } = await seedBatchWithRows(db, userId, {
    source: "csv",
    target,
    rows: [validated.value],
    dedupMode: "update",
  });
  const result = await commitRow(
    db,
    adminActorFor(userId),
    rowIds[0] ?? "",
    target,
    "update",
    signal,
  );
  expect(result.ok && result.value.status).toBe("imported");
}

async function seedOrg(db: TestDb, ownerId: string): Promise<string> {
  const [org] = await db
    .insert(organizations)
    .values({
      name: "Acme",
      ownerId,
      visibilityLevel: "all",
      customFields: { region: "EMEA", tier: "Gold" },
    })
    .returning();
  return org?.id ?? "";
}

async function seedPerson(db: TestDb, ownerId: string, orgId: string): Promise<string> {
  const [person] = await db
    .insert(persons)
    .values({
      name: "Jane",
      ownerId,
      orgId,
      visibilityLevel: "all",
      emails: [WORK_EMAIL],
      primaryEmail: WORK_EMAIL.value,
      phones: [WORK_PHONE],
      customFields: { region: "EMEA", tier: "Gold" },
    })
    .returning();
  return person?.id ?? "";
}

it("keeps an organization's custom fields when the file has no custom field columns", async () => {
  await withTestDb(async (db) => {
    const user = await seedUser(db);
    await seedTextFields(db, "organization");
    const orgId = await seedOrg(db, user.id);

    await importUpdate(db, user.id, "organization", { name: "Acme", industry: "Rail" });

    const [org] = await db.select().from(organizations).where(eq(organizations.id, orgId));
    expect(org?.industry).toBe("Rail");
    expect(org?.customFields).toEqual({ region: "EMEA", tier: "Gold" });
  });
});

it("changes only the organization custom field the file has a value for", async () => {
  await withTestDb(async (db) => {
    const user = await seedUser(db);
    await seedTextFields(db, "organization");
    const orgId = await seedOrg(db, user.id);

    await importUpdate(db, user.id, "organization", {
      name: "Acme",
      customFields: { region: "APAC" },
    });

    const [org] = await db.select().from(organizations).where(eq(organizations.id, orgId));
    expect(org?.customFields).toEqual({ region: "APAC", tier: "Gold" });
  });
});

it("changes only the person custom field the file has a value for", async () => {
  await withTestDb(async (db) => {
    const user = await seedUser(db);
    await seedTextFields(db, "person");
    const personId = await seedPerson(db, user.id, await seedOrg(db, user.id));

    await importUpdate(db, user.id, "person", {
      name: "Jane",
      emails: [WORK_EMAIL],
      customFields: { region: "APAC" },
    });

    const [person] = await db.select().from(persons).where(eq(persons.id, personId));
    expect(person?.customFields).toEqual({ region: "APAC", tier: "Gold" });
  });
});

it("keeps a person's phones and organization when the file has neither column", async () => {
  await withTestDb(async (db) => {
    const user = await seedUser(db);
    const orgId = await seedOrg(db, user.id);
    const personId = await seedPerson(db, user.id, orgId);

    await importUpdate(db, user.id, "person", { name: "Jane Doe", emails: [WORK_EMAIL] });

    const [person] = await db.select().from(persons).where(eq(persons.id, personId));
    expect(person?.name).toBe("Jane Doe");
    expect(person?.phones).toEqual([WORK_PHONE]);
    expect(person?.orgId).toBe(orgId);
  });
});

it("keeps a person's emails when a row matched by Pipedrive ID has no email", async () => {
  await withTestDb(async (db) => {
    const user = await seedUser(db);
    const personId = await seedPerson(db, user.id, await seedOrg(db, user.id));

    const updated = await db.transaction((tx) =>
      applyUpdate(
        tx,
        adminActorFor(user.id),
        "person",
        personId,
        { name: "Jane Doe", emails: [], phones: [], orgId: null, customFields: {} },
        signal,
      ),
    );
    expect(updated.ok).toBe(true);

    const [person] = await db.select().from(persons).where(eq(persons.id, personId));
    expect(person?.emails).toEqual([WORK_EMAIL]);
    expect(person?.primaryEmail).toBe(WORK_EMAIL.value);
  });
});

it("keeps the address parts the file has no value for", async () => {
  await withTestDb(async (db) => {
    const user = await seedUser(db);
    const orgId = await seedOrg(db, user.id);
    await db
      .update(organizations)
      .set({ address: { street: "Main St", city: "Boston", country: "US" } })
      .where(eq(organizations.id, orgId));

    await importUpdate(db, user.id, "organization", { name: "Acme", address: { city: "Salem" } });

    const [org] = await db.select().from(organizations).where(eq(organizations.id, orgId));
    expect(org?.address).toEqual({ street: "Main St", city: "Salem", country: "US" });
  });
});
