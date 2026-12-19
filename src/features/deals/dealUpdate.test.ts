import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { deals, lostReasons, organizations } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { createDef } from "@/features/custom-fields/defsRepo";
import { updateDeal } from "./dealActions";
import { adminSession, regularSession } from "./dealMove.test-helpers";
import { setupDeal } from "./dealUpdate.test-helpers";

describe("updateDeal: field updates", () => {
  it("owner updates title and value successfully", async () => {
    await withTestDb(async (db) => {
      const { u, deal } = await setupDeal(db);
      const r = await updateDeal(
        db,
        adminSession(u.id),
        {
          dealId: deal.id,
          expectedUpdatedAt: deal.updatedAt.toISOString(),
          title: "Updated Title",
          value: 5000,
        },
        new AbortController().signal,
      );
      expect(r.ok).toBe(true);
      if (r.ok === false) return;
      expect(r.value.title).toBe("Updated Title");
      expect(r.value.value).toBe("5000.00");
    });
  });

  it("validates deal custom fields against the active defs before persisting", async () => {
    await withTestDb(async (db) => {
      const { u, deal } = await setupDeal(db);
      const signal = new AbortController().signal;
      const def = await createDef(
        db,
        { targetEntity: "deal", type: "numeric", name: "Budget" },
        signal,
      );
      if (def.ok === false) throw new Error("def seed failed");
      const key = def.value.key;

      const okRes = await updateDeal(
        db,
        adminSession(u.id),
        {
          dealId: deal.id,
          expectedUpdatedAt: deal.updatedAt.toISOString(),
          customFields: { [key]: 4200 },
        },
        signal,
      );
      expect(okRes.ok).toBe(true);
      if (okRes.ok === false) return;
      expect((okRes.value.customFields as Record<string, unknown>)[key]).toBe(4200);

      const unknown = await updateDeal(
        db,
        adminSession(u.id),
        {
          dealId: deal.id,
          expectedUpdatedAt: okRes.value.updatedAt.toISOString(),
          customFields: { not_a_field: "x" },
        },
        signal,
      );
      expect(unknown.ok).toBe(false);
      if (unknown.ok === true) return;
      expect(unknown.error.id).toBe("E_CF_003");

      const wrongType = await updateDeal(
        db,
        adminSession(u.id),
        {
          dealId: deal.id,
          expectedUpdatedAt: okRes.value.updatedAt.toISOString(),
          customFields: { [key]: "not a number" },
        },
        signal,
      );
      expect(wrongType.ok).toBe(false);

      const [row] = await db.select().from(deals).where(eq(deals.id, deal.id));
      expect((row?.customFields as Record<string, unknown>)[key]).toBe(4200);
    });
  });

  it("updates and clears the linked organization with the CAS precondition", async () => {
    await withTestDb(async (db) => {
      const { u, deal } = await setupDeal(db);
      const [org] = await db
        .insert(organizations)
        .values({ name: "Target Org", ownerId: u.id, visibilityLevel: "all" })
        .returning();
      expect(org).toBeDefined();
      if (org === undefined) return;

      const linked = await updateDeal(
        db,
        adminSession(u.id),
        {
          dealId: deal.id,
          expectedUpdatedAt: deal.updatedAt.toISOString(),
          orgId: org.id,
        },
        new AbortController().signal,
      );
      expect(linked.ok).toBe(true);
      if (linked.ok === false) return;
      expect(linked.value.orgId).toBe(org.id);

      const unlinked = await updateDeal(
        db,
        adminSession(u.id),
        {
          dealId: deal.id,
          expectedUpdatedAt: linked.value.updatedAt.toISOString(),
          orgId: null,
        },
        new AbortController().signal,
      );
      expect(unlinked.ok).toBe(true);
      if (unlinked.ok === false) return;
      expect(unlinked.value.orgId).toBeNull();
    });
  });
});

describe("updateDeal: won/lost transitions", () => {
  it("status=won stamps wonTime and clears lostTime/lostReason", async () => {
    await withTestDb(async (db) => {
      const { u, deal } = await setupDeal(db);
      const r = await updateDeal(
        db,
        adminSession(u.id),
        {
          dealId: deal.id,
          expectedUpdatedAt: deal.updatedAt.toISOString(),
          status: "won",
        },
        new AbortController().signal,
      );
      expect(r.ok).toBe(true);
      if (r.ok === false) return;
      expect(r.value.status).toBe("won");
      expect(r.value.wonTime).not.toBeNull();
      expect(r.value.lostTime).toBeNull();
      expect(r.value.lostReason).toBeNull();
    });
  });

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

  it("status=lost without a reason succeeds with a null reason", async () => {
    await withTestDb(async (db) => {
      const { u, deal } = await setupDeal(db);
      const r = await updateDeal(
        db,
        adminSession(u.id),
        {
          dealId: deal.id,
          expectedUpdatedAt: deal.updatedAt.toISOString(),
          status: "lost",
        },
        new AbortController().signal,
      );
      expect(r.ok).toBe(true);
      if (r.ok === false) return;
      expect(r.value.status).toBe("lost");
      expect(r.value.lostTime).not.toBeNull();
      expect(r.value.lostReason).toBeNull();
    });
  });

  it("status=lost with a whitespace-only reason succeeds with a null reason", async () => {
    await withTestDb(async (db) => {
      const { u, deal } = await setupDeal(db);
      const r = await updateDeal(
        db,
        adminSession(u.id),
        {
          dealId: deal.id,
          expectedUpdatedAt: deal.updatedAt.toISOString(),
          status: "lost",
          lostReason: "   ",
        },
        new AbortController().signal,
      );
      expect(r.ok).toBe(true);
      if (r.ok === false) return;
      expect(r.value.status).toBe("lost");
      expect(r.value.lostTime).not.toBeNull();
      expect(r.value.lostReason).toBeNull();
    });
  });

  it("status=lost with a reason stamps lostTime and persists lostReason", async () => {
    await withTestDb(async (db) => {
      const { u, deal } = await setupDeal(db);
      const r = await updateDeal(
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
      expect(r.ok).toBe(true);
      if (r.ok === false) return;
      expect(r.value.status).toBe("lost");
      expect(r.value.lostTime).not.toBeNull();
      expect(r.value.lostReason).toBe("No budget");
      expect(r.value.wonTime).toBeNull();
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

  it("status=open clears wonTime, lostTime, and lostReason when reopening a won deal", async () => {
    await withTestDb(async (db) => {
      const { u, deal } = await setupDeal(db);
      const won = await updateDeal(
        db,
        adminSession(u.id),
        {
          dealId: deal.id,
          expectedUpdatedAt: deal.updatedAt.toISOString(),
          status: "won",
        },
        new AbortController().signal,
      );
      expect(won.ok).toBe(true);
      if (won.ok === false) return;

      const r = await updateDeal(
        db,
        adminSession(u.id),
        {
          dealId: won.value.id,
          expectedUpdatedAt: won.value.updatedAt.toISOString(),
          status: "open",
        },
        new AbortController().signal,
      );
      expect(r.ok).toBe(true);
      if (r.ok === false) return;
      expect(r.value.status).toBe("open");
      expect(r.value.wonTime).toBeNull();
      expect(r.value.lostTime).toBeNull();
      expect(r.value.lostReason).toBeNull();
    });
  });

  it("owner with deal.edit_own can update their own deal", async () => {
    await withTestDb(async (db) => {
      const { u, deal } = await setupDeal(db);
      const r = await updateDeal(
        db,
        regularSession(u.id),
        {
          dealId: deal.id,
          expectedUpdatedAt: deal.updatedAt.toISOString(),
          title: "My Update",
        },
        new AbortController().signal,
      );
      expect(r.ok).toBe(true);
      if (r.ok === false) return;
      expect(r.value.title).toBe("My Update");
    });
  });
});
