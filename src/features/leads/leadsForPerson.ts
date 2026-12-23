import { and, asc, desc, eq, isNull } from "drizzle-orm";
import type { Db } from "@/db/client";
import { leads } from "@/db/schema/leads";
import type { DealVisibilitySession } from "@/types/session";
import { leadVisibilityClause } from "./visibility";

export interface PersonLeadRow {
  id: string;
  title: string;
  archivedAt: Date | null;
  convertedDealId: string | null;
}

export async function leadsForPerson(
  db: Db,
  session: DealVisibilitySession,
  personId: string,
  signal: AbortSignal,
): Promise<PersonLeadRow[]> {
  signal.throwIfAborted();
  const rows = await db
    .select({
      id: leads.id,
      title: leads.title,
      archivedAt: leads.archivedAt,
      convertedDealId: leads.convertedDealId,
    })
    .from(leads)
    .where(
      and(eq(leads.personId, personId), isNull(leads.deletedAt), leadVisibilityClause(session)),
    )
    .orderBy(desc(leads.createdAt), asc(leads.id));
  signal.throwIfAborted();
  return rows;
}
