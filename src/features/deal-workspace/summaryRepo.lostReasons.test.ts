import { afterAll, beforeAll, expect, it } from "vitest";
import type { PermissionFlagKey } from "@/constants/permissionFlags";
import { deals, lostReasons } from "@/db/schema";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { updateSettings } from "@/features/settings/settingsRepo";
import { makeTestDb } from "@/test/db";
import { getWorkspace } from "./summaryRepo";

let h: Awaited<ReturnType<typeof makeTestDb>>;
const sig = () => new AbortController().signal;

beforeAll(async () => {
  h = await makeTestDb();
}, 60_000);

afterAll(async () => {
  await h.close();
});

async function seedWorkspace() {
  const user = await seedUser(h.db);
  const pipe = await seedPipelineWithStages(h.db, ["Lead"]);
  const [deal] = await h.db
    .insert(deals)
    .values({
      title: "Reasons",
      pipelineId: pipe.pipeline.id,
      stageId: pipe.stages[0]!.id,
      ownerId: user.id,
      visibilityLevel: "all",
    })
    .returning();
  if (deal === undefined) throw new Error("deal insert returned undefined");
  const actor = {
    id: user.id,
    type: "regular" as const,
    isActive: true,
    groupIds: new Set<string>(),
    flags: new Set<PermissionFlagKey>(),
    primaryVisibilityGroupId: null,
  };
  const r = await getWorkspace(h.db, actor, deal.id, sig());
  if (!r.ok) throw new Error("getWorkspace failed");
  return r.value;
}

it("lists lost reason options by their order column, not insertion order", async () => {
  await h.db.insert(lostReasons).values({ name: "Inserted first, ordered last", order: 1000 });
  await h.db.insert(lostReasons).values({ name: "Inserted second, ordered first", order: -1000 });
  const ws = await seedWorkspace();
  const names = ws.lostReasonOptions.map((o) => o.name);
  expect(names[0]).toBe("Inserted second, ordered first");
  expect(names.at(-1)).toBe("Inserted first, ordered last");
});

it("reports the lost reason as optional by default", async () => {
  const ws = await seedWorkspace();
  expect(ws.lostReasonRequired).toBe(false);
});

it("reports the lost reason as required once the workspace setting is on", async () => {
  await updateSettings(h.db, { requireLostReason: true }, sig());
  const ws = await seedWorkspace();
  expect(ws.lostReasonRequired).toBe(true);
});
