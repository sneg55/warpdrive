import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { customFieldDefs, importBatches, importRows } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { listDefs } from "@/features/custom-fields/defsRepo";
import { handleValidateJob } from "./validateJob";

it("validates against a custom field created by another process after the defs were cached", async () => {
  await withTestDb(async (db) => {
    const user = await seedUser(db, { isAdmin: true });
    const signal = AbortSignal.timeout(5000);
    await listDefs(db, "person", {}, signal);
    await db
      .insert(customFieldDefs)
      .values({ targetEntity: "person", type: "text", name: "Profile", key: "profile" });
    const [b] = await db
      .insert(importBatches)
      .values({
        targetEntity: "person",
        filename: "c.csv",
        status: "mapping_ready",
        totalRows: 1,
        columnMapping: {
          dedupMode: "skip",
          columns: {
            Name: { field: "name", isCustom: false, key: "" },
            Profile: { field: "", isCustom: true, key: "profile" },
          },
        },
        createdBy: user.id,
      })
      .returning();
    await db.insert(importRows).values({
      batchId: b!.id,
      rowNumber: 1,
      raw: { Name: "A", Profile: "Likes golf" },
      status: "pending",
    });

    await handleValidateJob(db, { data: { batchId: b!.id } }, signal);

    const [row] = await db.select().from(importRows).where(eq(importRows.batchId, b!.id));
    expect(row?.status).toBe("valid");
    expect((row?.mapped as { primary: { customFields: unknown } }).primary.customFields).toEqual({
      profile: "Likes golf",
    });
  });
});
