import { and, eq, isNull } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { activities } from "@/db/schema";
import { activityTypes } from "@/db/schema/activityTypes";
import { withTestDb } from "@/db/testing";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { convertLead } from "./leadConvert";
import { insertLead, seedSettings, session, sig } from "./leadConvert.test-helpers";

describe("convertLead with open activities", () => {
  it("moves the lead's open tasks to the deal and hands them to the converter", async () => {
    await withTestDb(async (db) => {
      const leadOwner = await seedUser(db);
      const converter = await seedUser(db);
      const pipe = await seedPipelineWithStages(db, ["Qualify"]);
      await seedSettings(db, { defaultPipelineId: pipe.pipeline.id });
      const [type] = await db.select({ id: activityTypes.id }).from(activityTypes).limit(1);
      const typeId = type?.id ?? "";
      const lead = await insertLead(db, leadOwner.id);
      const [openTask] = await db
        .insert(activities)
        .values([
          {
            typeId,
            subject: "Open task",
            ownerId: leadOwner.id,
            assigneeId: leadOwner.id,
            leadId: lead.id,
          },
          {
            typeId,
            subject: "Done task",
            ownerId: leadOwner.id,
            assigneeId: leadOwner.id,
            leadId: lead.id,
            done: true,
            doneAt: new Date(),
          },
        ])
        .returning();

      const r = await convertLead(
        db,
        session(converter.id),
        { leadId: lead.id, expectedUpdatedAt: lead.updatedAt.toISOString() },
        sig(),
      );
      expect(r).toMatchObject({ ok: true });
      if (!r.ok) return;

      const onDeal = await db
        .select()
        .from(activities)
        .where(eq(activities.dealId, r.value.dealId));
      const assignees = Object.fromEntries(onDeal.map((a) => [a.subject, a.assigneeId]));
      expect(assignees).toEqual({ "Open task": converter.id, "Done task": leadOwner.id });
      expect(onDeal.find((a) => a.subject === "Open task")?.id).toBe(openTask?.id);

      const liveOnLead = await db
        .select()
        .from(activities)
        .where(and(eq(activities.leadId, lead.id), isNull(activities.deletedAt)));
      expect(liveOnLead.map((a) => a.subject)).toEqual(["Done task"]);
    });
  });
});
