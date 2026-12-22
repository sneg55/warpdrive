import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { customFieldDefs, deals } from "@/db/schema";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { createApiToken } from "./tokensRepo";

export const SIG = (): AbortSignal => AbortSignal.timeout(10_000);

export const MISSING_ID = "b15f0e64-8d1c-4f3a-9e2b-6a7c5d4e3f21";
export const DEALS_URL = "http://localhost/api/v1/deals";
export const ORDER_KEY = "odoo_order_id";

export async function seedCaller(
  db: Db,
  options: { isAdmin?: boolean; scopes?: string[] } = {},
): Promise<{ userId: string; token: string }> {
  const user = await seedUser(db, { isAdmin: options.isAdmin ?? true });
  const created = await createApiToken(
    db,
    { userId: user.id, name: "Deals", scopes: options.scopes, createdBy: user.id },
    SIG(),
  );
  if (!created.ok) throw created.error;
  return { userId: user.id, token: created.value.token };
}

export async function seedBoard(
  db: Db,
  overrides?: Parameters<typeof seedPipelineWithStages>[2],
): Promise<{ pipelineId: string; first: string; second: string }> {
  const { pipeline, stages } = await seedPipelineWithStages(
    db,
    ["Lead in", "Offer sent"],
    overrides,
  );
  const [first, second] = stages;
  if (first === undefined || second === undefined) {
    throw new AppError(ERROR_IDS.DB_INSERT_FAILED, "seedBoard: stages missing");
  }
  return { pipelineId: pipeline.id, first: first.id, second: second.id };
}

export async function seedDeal(
  db: Db,
  values: Omit<typeof deals.$inferInsert, "title" | "visibilityLevel"> &
    Partial<Pick<typeof deals.$inferInsert, "title" | "visibilityLevel">>,
): Promise<typeof deals.$inferSelect> {
  const [row] = await db
    .insert(deals)
    .values({ title: "Acme retrofit", visibilityLevel: "all", ...values })
    .returning();
  if (row === undefined) throw new AppError(ERROR_IDS.DB_INSERT_FAILED, "seedDeal: no row");
  return row;
}

export async function seedOrderField(
  db: Db,
  overrides: Partial<typeof customFieldDefs.$inferInsert> = {},
): Promise<void> {
  await db.insert(customFieldDefs).values({
    targetEntity: "deal",
    type: "text",
    name: "Odoo order ID",
    key: ORDER_KEY,
    ...overrides,
  });
}

export function apiGet(token: string, url: string = DEALS_URL): Request {
  return new Request(url, { headers: { "x-api-token": token } });
}

export function apiSend(token: string, method: "POST" | "PATCH", body: unknown): Request {
  return new Request(DEALS_URL, {
    method,
    headers: { "x-api-token": token, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function errorId(res: Response): Promise<string> {
  return ((await res.json()) as { error: { id: string } }).error.id;
}
