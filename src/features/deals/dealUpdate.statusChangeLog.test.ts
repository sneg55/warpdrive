import { and, eq, isNull } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { changeLogs, lostReasons } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { updateDeal } from "./dealActions";
import { adminSession } from "./dealMove.test-helpers";
import { setupDeal } from "./dealUpdate.test-helpers";

type Db = Parameters<Parameters<typeof withTestDb>[0]>[0];
type Patch = Record<string, unknown>;

const sig = () => new AbortController().signal;

async function applyInOrder(db: Db, patches: Patch[]) {
  const { u, deal } = await setupDeal(db);
  let updatedAt = deal.updatedAt;
  for (const patch of patches) {
    const updated = await updateDeal(
      db,
      adminSession(u.id),
      { dealId: deal.id, expectedUpdatedAt: updatedAt.toISOString(), ...patch },
      sig(),
    );
    if (!updated.ok) throw updated.error;
    updatedAt = updated.value.updatedAt;
  }
  const logged = await db
    .select({
      oldValue: changeLogs.oldValue,
      newValue: changeLogs.newValue,
      actorId: changeLogs.actorId,
    })
    .from(changeLogs)
    .where(and(eq(changeLogs.entityId, deal.id), eq(changeLogs.field, "status")))
    .orderBy(changeLogs.createdAt);
  return { userId: u.id, logged };
}

describe("updateDeal: status history", () => {
  it("records marking a deal won", async () => {
    await withTestDb(async (db) => {
      const { userId, logged } = await applyInOrder(db, [{ status: "won" }]);
      expect(logged).toEqual([{ oldValue: "open", newValue: "won", actorId: userId }]);
    });
  });

  it("records marking a deal lost with its preset reason and comment", async () => {
    await withTestDb(async (db) => {
      const [reason] = await db.select().from(lostReasons).where(isNull(lostReasons.archivedAt));
      const { logged } = await applyInOrder(db, [
        { status: "lost", lostReasonId: reason?.id, lostReason: "Too slow" },
      ]);
      expect(logged.map((row) => row.newValue)).toEqual([
        { value: "lost", reason: reason?.name, comment: "Too slow" },
      ]);
    });
  });

  it("records nothing when the status is repeated or not sent", async () => {
    await withTestDb(async (db) => {
      const { logged } = await applyInOrder(db, [
        { status: "open" },
        { title: "Renamed" },
        { status: "won" },
        { status: "won" },
      ]);
      expect(logged).toHaveLength(1);
    });
  });
});
