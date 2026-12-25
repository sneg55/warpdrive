import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import type { AuthUser } from "@/features/permissions/types";
import { canSeeLinkedDeal, canSeeLinkedPerson } from "./emailVisibility";

export interface LinkedRecordNames {
  personName: string | null;
  dealTitle: string | null;
}

export async function linkedRecordNames(
  db: Db,
  actor: AuthUser,
  thread: { personId: string | null; dealId: string | null },
  signal: AbortSignal,
): Promise<LinkedRecordNames> {
  signal.throwIfAborted();
  const { personId, dealId } = thread;
  const names: LinkedRecordNames = { personName: null, dealTitle: null };
  if (personId !== null && (await canSeeLinkedPerson(db, actor, personId, signal))) {
    const found = await db.execute(sql`SELECT name FROM persons WHERE id=${personId}`);
    names.personName = (found.rows[0] as { name: string } | undefined)?.name ?? null;
  }
  if (dealId !== null && (await canSeeLinkedDeal(db, actor, dealId, signal))) {
    const found = await db.execute(sql`SELECT title FROM deals WHERE id=${dealId}`);
    names.dealTitle = (found.rows[0] as { title: string } | undefined)?.title ?? null;
  }
  signal.throwIfAborted();
  return names;
}
