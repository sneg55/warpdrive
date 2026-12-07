import { eq, isNull } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { deals, lostReasons } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { updateSettings } from "@/features/settings/settingsRepo";
import { updateDeal } from "./dealActions";
import { adminSession } from "./dealMove.test-helpers";
import { setupDeal } from "./dealUpdate.test-helpers";

const sig = () => new AbortController().signal;
type Db = Parameters<Parameters<typeof withTestDb>[0]>[0];

async function activeReason(db: Db): Promise<{ id: string; name: string }> {
  const [reason] = await db.select().from(lostReasons).where(isNull(lostReasons.archivedAt));
  if (reason === undefined) throw new Error("no seeded lost reason");
  return { id: reason.id, name: reason.name };
}

describe("updateDeal: required lost reason", () => {
  it("rejects status=lost without a preset reason with E_DEAL_018 when required", async () => {
    await withTestDb(async (db) => {
      const { u, deal } = await setupDeal(db);
      await updateSettings(db, { requireLostReason: true }, sig());
      const r = await updateDeal(
        db,
        adminSession(u.id),
        {
          dealId: deal.id,
          expectedUpdatedAt: deal.updatedAt.toISOString(),
          status: "lost",
          lostReason: "free text only",
        },
        sig(),
      );
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.error.id).toBe(ERROR_IDS.DEAL_LOST_REASON_MISSING);
      const [row] = await db.select().from(deals).where(eq(deals.id, deal.id));
      expect(row?.status).toBe("open");
    });
  });

  it("marks lost with a preset reason id and keeps the free text as the comment", async () => {
    await withTestDb(async (db) => {
      const { u, deal } = await setupDeal(db);
      await updateSettings(db, { requireLostReason: true }, sig());
      const reason = await activeReason(db);
      const r = await updateDeal(
        db,
        adminSession(u.id),
        {
          dealId: deal.id,
          expectedUpdatedAt: deal.updatedAt.toISOString(),
          status: "lost",
          lostReasonId: reason.id,
          lostReason: "they picked a rival",
        },
        sig(),
      );
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.value.status).toBe("lost");
      expect(r.value.lostReasonId).toBe(reason.id);
      expect(r.value.lostReason).toBe("they picked a rival");
    });
  });

  it("marks lost with a preset reason given by exact name", async () => {
    await withTestDb(async (db) => {
      const { u, deal } = await setupDeal(db);
      await updateSettings(db, { requireLostReason: true }, sig());
      const reason = await activeReason(db);
      const r = await updateDeal(
        db,
        adminSession(u.id),
        {
          dealId: deal.id,
          expectedUpdatedAt: deal.updatedAt.toISOString(),
          status: "lost",
          lostReasonName: reason.name,
        },
        sig(),
      );
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.value.lostReasonId).toBe(reason.id);
    });
  });

  it("rejects an unknown preset reason with E_DEAL_005 even when not required", async () => {
    await withTestDb(async (db) => {
      const { u, deal } = await setupDeal(db);
      const r = await updateDeal(
        db,
        adminSession(u.id),
        {
          dealId: deal.id,
          expectedUpdatedAt: deal.updatedAt.toISOString(),
          status: "lost",
          lostReasonId: crypto.randomUUID(),
        },
        sig(),
      );
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.error.id).toBe(ERROR_IDS.DEAL_LOST_REASON_INVALID);
    });
  });

  it("clears the preset reason when a lost deal is set to won", async () => {
    await withTestDb(async (db) => {
      const { u, deal } = await setupDeal(db);
      const reason = await activeReason(db);
      const lost = await updateDeal(
        db,
        adminSession(u.id),
        {
          dealId: deal.id,
          expectedUpdatedAt: deal.updatedAt.toISOString(),
          status: "lost",
          lostReasonId: reason.id,
        },
        sig(),
      );
      if (!lost.ok) throw new Error("lost update failed");
      const won = await updateDeal(
        db,
        adminSession(u.id),
        { dealId: deal.id, expectedUpdatedAt: lost.value.updatedAt.toISOString(), status: "won" },
        sig(),
      );
      expect(won.ok).toBe(true);
      if (!won.ok) return;
      expect(won.value.lostReasonId).toBeNull();
    });
  });

  it("leaves updates that do not set status=lost alone when required", async () => {
    await withTestDb(async (db) => {
      const { u, deal } = await setupDeal(db);
      await updateSettings(db, { requireLostReason: true }, sig());
      const r = await updateDeal(
        db,
        adminSession(u.id),
        { dealId: deal.id, expectedUpdatedAt: deal.updatedAt.toISOString(), title: "Renamed" },
        sig(),
      );
      expect(r.ok).toBe(true);
    });
  });
});
