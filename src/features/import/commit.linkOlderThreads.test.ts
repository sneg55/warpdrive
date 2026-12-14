import { describe, expect, it } from "vitest";
import { importBatches, importRows } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import {
  SIG,
  seedMailbox,
  seedThread,
  type TestDb,
  threadPersonId,
} from "@/features/email/linkOlderThreads.test-helpers";
import { commitRow, type ImportActor } from "./commit";

function importer(id: string): ImportActor {
  return {
    id,
    type: "regular",
    isActive: true,
    groupIds: new Set<string>(),
    primaryVisibilityGroupId: null,
    flags: new Set(["contact.create" as const]),
  };
}

async function seedPersonRow(db: TestDb, userId: string, email: string): Promise<string> {
  const [batch] = await db
    .insert(importBatches)
    .values({ targetEntity: "person", filename: "people.csv", createdBy: userId })
    .returning();
  const [row] = await db
    .insert(importRows)
    .values({
      batchId: batch?.id ?? "",
      rowNumber: 1,
      raw: {},
      mapped: {
        primary: {
          name: "Imported Jane",
          emails: [{ label: "work", value: email, primary: true }],
          phones: [],
          orgId: null,
          customFields: {},
        },
      },
      status: "valid",
    })
    .returning();
  return row?.id ?? "";
}

describe("importing a person links their older threads", () => {
  it("links an unlinked thread with the imported person's address", async () => {
    await withTestDb(async (db) => {
      const me = await seedUser(db, { email: "me@example.com" });
      const acct = await seedMailbox(db, me.id, "me@example.com");
      const thread = await seedThread(db, {
        accountId: acct,
        providerThreadId: "g-import",
        from: "Jane@Acme.test",
      });
      const rowId = await seedPersonRow(db, me.id, "jane@acme.test");

      const r = await commitRow(db, importer(me.id), rowId, "person", "skip", SIG());
      if (!r.ok) throw r.error;

      const personId = await threadPersonId(db, thread);
      expect(personId).not.toBeNull();
      expect(r.value).toMatchObject({ entityId: personId });
    });
  });
});
