import { eq, isNull } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { deals, lostReasons } from "@/db/schema";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import type { PermSetUser } from "@/features/permissions/effective";
import { updateSettings } from "@/features/settings/settingsRepo";
import { makeTestDb } from "@/test/db";
import { markLost } from "./wonLost";

let h: Awaited<ReturnType<typeof makeTestDb>>;
const sig = () => new AbortController().signal;

beforeAll(async () => {
  h = await makeTestDb();
  await updateSettings(h.db, { requireLostReason: true }, sig());
}, 60_000);

afterAll(async () => {
  await h.close();
});

async function seedOpenDeal(): Promise<{ dealId: string; actor: PermSetUser }> {
  const user = await seedUser(h.db);
  const pipe = await seedPipelineWithStages(h.db, ["Qualified"]);
  const [deal] = await h.db
    .insert(deals)
    .values({
      title: "Required reason deal",
      pipelineId: pipe.pipeline.id,
      stageId: pipe.stages[0]!.id,
      ownerId: user.id,
      visibilityLevel: "all",
    })
    .returning();
  if (deal === undefined) throw new Error("deal insert returned undefined");
  const actor: PermSetUser = {
    id: user.id,
    type: "admin",
    isActive: true,
    groupIds: new Set(),
    flags: new Set(),
  };
  return { dealId: deal.id, actor };
}

async function statusOf(dealId: string): Promise<string | undefined> {
  const [row] = await h.db.select({ status: deals.status }).from(deals).where(eq(deals.id, dealId));
  return row?.status;
}

it("markLost rejects a missing reason with E_DEAL_018 when the workspace requires one", async () => {
  const { dealId, actor } = await seedOpenDeal();
  const r = await markLost(h.db, actor, dealId, { lostReasonId: null, lostReason: "x" }, sig());
  expect(r.ok).toBe(false);
  if (r.ok) return;
  expect(r.error.id).toBe(ERROR_IDS.DEAL_LOST_REASON_MISSING);
  expect(await statusOf(dealId)).toBe("open");
});

it("markLost accepts an active preset reason when the workspace requires one", async () => {
  const { dealId, actor } = await seedOpenDeal();
  const [reason] = await h.db.select().from(lostReasons).where(isNull(lostReasons.archivedAt));
  if (reason === undefined) throw new Error("no seeded lost reason");
  const r = await markLost(
    h.db,
    actor,
    dealId,
    { lostReasonId: reason.id, lostReason: null },
    sig(),
  );
  expect(r.ok).toBe(true);
  if (!r.ok) return;
  expect(r.value.status).toBe("lost");
  expect(r.value.lostReasonId).toBe(reason.id);
});

it("markLost allows no reason when every preset reason is archived", async () => {
  await h.db.update(lostReasons).set({ archivedAt: new Date() });
  const { dealId, actor } = await seedOpenDeal();
  const r = await markLost(h.db, actor, dealId, { lostReasonId: null, lostReason: null }, sig());
  expect(r.ok).toBe(true);
  expect(await statusOf(dealId)).toBe("lost");
});
