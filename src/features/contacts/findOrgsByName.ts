import { and, isNull, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import type { Organization } from "@/db/schema";
import { organizations } from "@/db/schema";
import { canSee } from "@/features/permissions/canSee";
import { toVisibleRecord } from "./orgsRepo";
import type { ContactActor } from "./personsRepo";

export async function findOrgsByName(
  db: Db,
  actor: ContactActor,
  query: string,
  page: { start: number; limit: number },
  signal: AbortSignal,
): Promise<Organization[]> {
  signal.throwIfAborted();
  const literal = query.trim();
  const pattern = `%${escapeLikePattern(literal)}%`;
  const prefixPattern = `${escapeLikePattern(literal)}%`;
  const rows = await db
    .select()
    .from(organizations)
    .where(
      and(
        isNull(organizations.deletedAt),
        sql`lower(${organizations.name}) like lower(${pattern})`,
      ),
    )
    .orderBy(
      sql`case
        when lower(${organizations.name}) = lower(${literal}) then 0
        when lower(${organizations.name}) like lower(${prefixPattern}) then 1
        else 2
      end`,
      sql`lower(${organizations.name})`,
      organizations.id,
    );
  signal.throwIfAborted();
  const visible = rows.filter((row) => canSee(actor, toVisibleRecord(row)) === true);
  return visible.slice(page.start, page.start + page.limit);
}

function escapeLikePattern(text: string): string {
  return text.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}
