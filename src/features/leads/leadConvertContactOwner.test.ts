import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { persons } from "@/db/schema/persons";
import { withTestDb } from "@/db/testing";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { convertLead } from "./leadConvert";
import { insertLead, seedSettings, session, sig } from "./leadConvert.test-helpers";

type TestDb = Parameters<Parameters<typeof withTestDb>[0]>[0];

async function seedContact(db: TestDb, ownerId: string): Promise<string> {
  const [person] = await db
    .insert(persons)
    .values({ name: "Creator", ownerId, visibilityLevel: "all" })
    .returning();
  if (person === undefined) throw new Error("person seed failed");
  return person.id;
}

async function contactOwner(db: TestDb, personId: string): Promise<string | undefined> {
  const [person] = await db.select().from(persons).where(eq(persons.id, personId));
  return person?.ownerId;
}

describe("convertLead contact ownership", () => {
  it("hands the lead owner's contact to the user who converts", async () => {
    await withTestDb(async (db) => {
      const leadOwner = await seedUser(db);
      const converter = await seedUser(db);
      const pipe = await seedPipelineWithStages(db, ["Qualify"]);
      await seedSettings(db, { defaultPipelineId: pipe.pipeline.id });
      const personId = await seedContact(db, leadOwner.id);
      const lead = await insertLead(db, leadOwner.id, { personId });

      const r = await convertLead(
        db,
        session(converter.id),
        { leadId: lead.id, expectedUpdatedAt: lead.updatedAt.toISOString() },
        sig(),
      );

      expect(r.ok).toBe(true);
      expect(await contactOwner(db, personId)).toBe(converter.id);
    });
  });

  it("leaves a contact that belongs to someone other than the lead's owner", async () => {
    await withTestDb(async (db) => {
      const leadOwner = await seedUser(db);
      const contactRep = await seedUser(db);
      const converter = await seedUser(db);
      const pipe = await seedPipelineWithStages(db, ["Qualify"]);
      await seedSettings(db, { defaultPipelineId: pipe.pipeline.id });
      const personId = await seedContact(db, contactRep.id);
      const lead = await insertLead(db, leadOwner.id, { personId });

      const r = await convertLead(
        db,
        session(converter.id),
        { leadId: lead.id, expectedUpdatedAt: lead.updatedAt.toISOString() },
        sig(),
      );

      expect(r.ok).toBe(true);
      expect(await contactOwner(db, personId)).toBe(contactRep.id);
    });
  });

  it("keeps the contact's owner when the conversion is refused as stale", async () => {
    await withTestDb(async (db) => {
      const leadOwner = await seedUser(db);
      const converter = await seedUser(db);
      const pipe = await seedPipelineWithStages(db, ["Qualify"]);
      await seedSettings(db, { defaultPipelineId: pipe.pipeline.id });
      const personId = await seedContact(db, leadOwner.id);
      const lead = await insertLead(db, leadOwner.id, { personId });

      const r = await convertLead(
        db,
        session(converter.id),
        { leadId: lead.id, expectedUpdatedAt: new Date(0).toISOString() },
        sig(),
      );

      expect(r.ok).toBe(false);
      expect(await contactOwner(db, personId)).toBe(leadOwner.id);
    });
  });
});
