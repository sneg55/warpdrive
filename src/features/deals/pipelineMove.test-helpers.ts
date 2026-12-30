import { and, eq, inArray } from "drizzle-orm";
import { Client } from "pg";
import { dealMovedChannel } from "@/constants/boardChannels";
import type { AppError } from "@/constants/errorIds";
import type { PermissionFlagKey } from "@/constants/permissionFlags";
import { changeLogs, deals, pipelines, visibilityGroups } from "@/db/schema";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { changeStage } from "@/features/deal-workspace/changeStage";
import type { PermSetUser } from "@/features/permissions/effective";
import type { TestDb } from "@/test/db";
import { first } from "@/test/first";
import type { Result } from "@/types/result";
import { bulkUpdateStage } from "./bulkActions";
import { moveDeal } from "./dealMove";

type DealRow = typeof deals.$inferSelect;

export const signal = () => new AbortController().signal;

export function editor(id: string, groupIds: string[] = []): PermSetUser {
  return {
    id,
    type: "regular",
    isActive: true,
    groupIds: new Set(groupIds),
    flags: new Set<PermissionFlagKey>(["bulk.edit", "deal.edit_any"]),
  };
}

export interface MoveRequest {
  deal: DealRow;
  toStageId: string;
  toPipelineId?: string;
}

export type MoveRoute = (
  h: TestDb,
  actor: PermSetUser,
  request: MoveRequest,
) => Promise<Result<unknown, AppError>>;

export const singleDealRoutes: [string, MoveRoute][] = [
  [
    "changeStage",
    (h, actor, { deal, ...target }) =>
      changeStage(
        h.db,
        actor,
        { dealId: deal.id, expectedUpdatedAt: deal.updatedAt.toISOString(), ...target },
        signal(),
      ),
  ],
  [
    "moveDeal",
    (h, actor, { deal, ...target }) =>
      moveDeal(
        h.db,
        actor,
        { dealId: deal.id, expectedUpdatedAt: deal.updatedAt.toISOString(), ...target },
        signal(),
      ),
  ],
];

export const allRoutes: [string, MoveRoute][] = [
  ...singleDealRoutes,
  [
    "bulkUpdateStage",
    (h, actor, { deal, ...target }) =>
      bulkUpdateStage(h.db, actor, { dealIds: [deal.id], ...target }, signal()),
  ],
];

export async function seedTwoPipelines(h: TestDb) {
  const mover = await seedUser(h.db);
  const sales = await seedPipelineWithStages(h.db, ["Lead", "Proposal", "Contract"]);
  const onboarding = await seedPipelineWithStages(h.db, ["Kickoff", "Setup", "Live"]);
  const idOf = (stages: { id: string }[], at: number) =>
    first(stages.slice(at, at + 1), "stage").id;
  const salesStage = (at: number) => idOf(sales.stages, at);
  const onboardingStage = (at: number) => idOf(onboarding.stages, at);

  async function seedDeal(overrides: Partial<typeof deals.$inferInsert> = {}): Promise<DealRow> {
    const rows = await h.db
      .insert(deals)
      .values({
        title: "Deal",
        pipelineId: sales.pipeline.id,
        stageId: salesStage(1),
        ownerId: mover.id,
        visibilityLevel: "all",
        ...overrides,
      })
      .returning();
    return first(rows, "deal");
  }

  return {
    mover,
    actor: editor(mover.id),
    sales: sales.pipeline,
    onboarding: onboarding.pipeline,
    salesStage,
    onboardingStage,
    seedDeal,
  };
}

export async function readDeal(h: TestDb, id: string): Promise<DealRow> {
  return first(await h.db.select().from(deals).where(eq(deals.id, id)), "deal");
}

export async function readMoveLines(h: TestDb, dealId: string) {
  const rows = await h.db
    .select({ field: changeLogs.field, from: changeLogs.oldValue, to: changeLogs.newValue })
    .from(changeLogs)
    .where(
      and(eq(changeLogs.entityId, dealId), inArray(changeLogs.field, ["pipelineId", "stageId"])),
    );
  return rows.sort((a, b) => a.field.localeCompare(b.field));
}

export async function hidePipeline(h: TestDb, pipelineId: string): Promise<string> {
  const groups = await h.db
    .insert(visibilityGroups)
    .values({ name: `Hidden ${pipelineId}` })
    .returning();
  const groupId = first(groups, "group").id;
  await h.db
    .update(pipelines)
    .set({ visibilityGroupId: groupId })
    .where(eq(pipelines.id, pipelineId));
  return groupId;
}

export async function boardEventsDuring(
  h: TestDb,
  pipelineIds: string[],
  run: () => Promise<unknown>,
) {
  const client = new Client({ connectionString: h.url });
  await client.connect();
  const events: { pipelineId: string; type: string; data: Record<string, unknown> }[] = [];
  client.on("notification", ({ channel, payload }) => {
    const event = JSON.parse(payload ?? "{}") as { type: string; data: Record<string, unknown> };
    const pipelineId = pipelineIds.find((id) => dealMovedChannel(id) === channel) ?? channel;
    events.push({ pipelineId, type: event.type, data: event.data });
  });
  try {
    for (const id of pipelineIds) await client.query(`LISTEN "${dealMovedChannel(id)}"`);
    await run();
    await client.query("SELECT 1");
    return events;
  } finally {
    await client.end();
  }
}
