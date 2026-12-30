import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { deals } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { buildAppContext } from "@/server/actorContext";
import { hydrateActor } from "@/server/hydrateActor";
import { first } from "@/test/first";
import { registerWriteTools } from "./writes";

type Db = Parameters<Parameters<typeof withTestDb>[0]>[0];
const sig = () => AbortSignal.timeout(5_000);

async function setup(db: Db) {
  const user = await seedUser(db, { isAdmin: true });
  const sales = await seedPipelineWithStages(db, ["Proposal"]);
  const onboarding = await seedPipelineWithStages(db, ["Kickoff"]);
  const rows = await db
    .insert(deals)
    .values({
      title: "MCP deal",
      pipelineId: sales.pipeline.id,
      stageId: first(sales.stages, "stage").id,
      ownerId: user.id,
      visibilityLevel: "all",
    })
    .returning();
  const deal = first(rows, "deal");
  const actor = await hydrateActor(db, user.id, sig());
  if (actor === null) throw new Error("actor did not hydrate");
  const server = new McpServer({ name: "move-deal-test", version: "1.0.0" });
  const tools = registerWriteTools(server, () => buildAppContext(db, actor, "mcp:"), db);
  const target = {
    toPipelineId: onboarding.pipeline.id,
    toStageId: first(onboarding.stages, "stage").id,
  };
  const move = async (input: { toStageId: string; toPipelineId?: string }) => {
    const result = await tools.invoke("move_deal_stage", {
      dealId: deal.id,
      expectedUpdatedAt: deal.updatedAt.toISOString(),
      ...input,
    });
    const block = result.content[0];
    return { isError: result.isError === true, text: block?.type === "text" ? block.text : "" };
  };
  const pipelineNow = async () =>
    first(await db.select().from(deals).where(eq(deals.id, deal.id)), "deal").pipelineId;
  return { deal, target, move, pipelineNow };
}

it("refuses a stage of another pipeline when the pipeline is not named", async () => {
  await withTestDb(async (db) => {
    const { deal, target, move, pipelineNow } = await setup(db);
    const answer = await move({ toStageId: target.toStageId });
    expect(answer.isError).toBe(true);
    expect(answer.text).toContain(ERROR_IDS.DEAL_STAGE_MISMATCH);
    expect(await pipelineNow()).toBe(deal.pipelineId);
  });
});

it("moves the deal to another pipeline when toPipelineId names it", async () => {
  await withTestDb(async (db) => {
    const { target, move, pipelineNow } = await setup(db);
    expect((await move(target)).isError).toBe(false);
    expect(await pipelineNow()).toBe(target.toPipelineId);
  });
});
