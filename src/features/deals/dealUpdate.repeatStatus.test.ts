import { describe, expect, it } from "vitest";
import { lostReasons } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { updateDeal } from "./dealActions";
import { adminSession } from "./dealMove.test-helpers";
import { setupDeal } from "./dealUpdate.test-helpers";

describe("updateDeal: repeating the current won/lost status", () => {
  it("status=won repeated on an already won deal keeps the original wonTime", async () => {
    await withTestDb(async (db) => {
      const { u, deal } = await setupDeal(db);
      const first = await updateDeal(
        db,
        adminSession(u.id),
        {
          dealId: deal.id,
          expectedUpdatedAt: deal.updatedAt.toISOString(),
          status: "won",
        },
        new AbortController().signal,
      );
      expect(first.ok).toBe(true);
      if (first.ok === false) return;

      const second = await updateDeal(
        db,
        adminSession(u.id),
        {
          dealId: first.value.id,
          expectedUpdatedAt: first.value.updatedAt.toISOString(),
          status: "won",
        },
        new AbortController().signal,
      );
      expect(second.ok).toBe(true);
      if (second.ok === false) return;
      expect(second.value.wonTime).toEqual(first.value.wonTime);
    });
  });

  it("status=lost repeated with a new reason keeps lostTime and updates the reason", async () => {
    await withTestDb(async (db) => {
      const { u, deal } = await setupDeal(db);
      const first = await updateDeal(
        db,
        adminSession(u.id),
        {
          dealId: deal.id,
          expectedUpdatedAt: deal.updatedAt.toISOString(),
          status: "lost",
          lostReason: "No budget",
        },
        new AbortController().signal,
      );
      expect(first.ok).toBe(true);
      if (first.ok === false) return;

      const second = await updateDeal(
        db,
        adminSession(u.id),
        {
          dealId: first.value.id,
          expectedUpdatedAt: first.value.updatedAt.toISOString(),
          status: "lost",
          lostReason: "Chose a competitor",
        },
        new AbortController().signal,
      );
      expect(second.ok).toBe(true);
      if (second.ok === false) return;
      expect(second.value.lostTime).toEqual(first.value.lostTime);
      expect(second.value.lostReason).toBe("Chose a competitor");
    });
  });

  it("status=lost repeated without a new reason keeps lostTime and the saved reason", async () => {
    await withTestDb(async (db) => {
      const { u, deal } = await setupDeal(db);
      const [savedReason] = await db.select().from(lostReasons).limit(1);
      expect(savedReason).toBeDefined();
      if (savedReason === undefined) return;
      const first = await updateDeal(
        db,
        adminSession(u.id),
        {
          dealId: deal.id,
          expectedUpdatedAt: deal.updatedAt.toISOString(),
          status: "lost",
          lostReasonId: savedReason.id,
          lostReason: "No budget",
        },
        new AbortController().signal,
      );
      expect(first.ok).toBe(true);
      if (first.ok === false) return;

      const second = await updateDeal(
        db,
        adminSession(u.id),
        {
          dealId: first.value.id,
          expectedUpdatedAt: first.value.updatedAt.toISOString(),
          status: "lost",
        },
        new AbortController().signal,
      );
      expect(second.ok).toBe(true);
      if (second.ok === false) return;
      expect(second.value.lostTime).toEqual(first.value.lostTime);
      expect(second.value.lostReason).toBe("No budget");
      expect(second.value.lostReasonId).toBe(savedReason.id);
    });
  });
});
