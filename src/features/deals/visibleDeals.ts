import { and, desc, eq, isNull, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { DealStatus } from "@/constants/dealStatus";
import { deals, pipelines } from "@/db/schema";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import type { DealVisibilitySession } from "@/types/session";
import { dealVisibilityClause } from "./visibility";

type DealRow = typeof deals.$inferSelect;

const d = alias(deals, "d");
const p = alias(pipelines, "p");

function visibleDeals(db: DbOrTx, session: DealVisibilitySession, where: SQL | undefined) {
  return db
    .select({ deal: d })
    .from(d)
    .innerJoin(p, eq(p.id, d.pipelineId))
    .where(and(isNull(d.deletedAt), eq(p.isArchived, false), dealVisibilityClause(session), where));
}

export async function findVisibleDeal(
  db: DbOrTx,
  session: DealVisibilitySession,
  dealId: string,
  signal: AbortSignal,
): Promise<DealRow | null> {
  signal.throwIfAborted();
  const [row] = await visibleDeals(db, session, eq(d.id, dealId));
  signal.throwIfAborted();
  return row?.deal ?? null;
}

export interface VisibleDealsQuery {
  personId?: string;
  orgId?: string;
  status?: DealStatus;
  customFields: Record<string, string>;
  start: number;
  limit: number;
}

export async function listVisibleDeals(
  db: DbOrTx,
  session: DealVisibilitySession,
  query: VisibleDealsQuery,
  signal: AbortSignal,
): Promise<DealRow[]> {
  signal.throwIfAborted();
  const filters = and(
    isNull(d.archivedAt),
    query.personId === undefined ? undefined : eq(d.personId, query.personId),
    query.orgId === undefined ? undefined : eq(d.orgId, query.orgId),
    query.status === undefined ? undefined : eq(d.status, query.status),
    Object.keys(query.customFields).length === 0
      ? undefined
      : sql`${d.customFields} @> ${JSON.stringify(query.customFields)}::jsonb`,
  );
  const rows = await visibleDeals(db, session, filters)
    .orderBy(desc(d.createdAt), desc(d.id))
    .limit(query.limit)
    .offset(query.start);
  signal.throwIfAborted();
  return rows.map((row) => row.deal);
}
