import { sql } from "drizzle-orm";
import { z } from "zod";
import { EMAIL_PROVIDER_KIND } from "@/constants/email";
import { CALENDAR_SCOPES } from "@/constants/scheduling";
import type { DbOrTx } from "@/server/realtime/channelVersions";

const storedScopes = z.array(z.string());

export function hasCalendarScopes(scopes: unknown): boolean {
  const parsed = storedScopes.safeParse(scopes);
  return parsed.success && CALENDAR_SCOPES.every((s) => parsed.data.includes(s));
}

export type CalendarConnection =
  | { state: "ready"; accountId: string }
  | { state: "needs_permission" }
  | { state: "needs_gmail" };

export async function readCalendarConnection(
  db: DbOrTx,
  userId: string,
  signal: AbortSignal,
): Promise<CalendarConnection> {
  signal.throwIfAborted();
  const res = await db.execute(sql`
    SELECT id, scopes FROM email_accounts
    WHERE user_id = ${userId} AND kind = 'personal'
      AND provider = ${EMAIL_PROVIDER_KIND.gmail} AND status = 'connected'
  `);
  signal.throwIfAborted();
  const row = res.rows[0] as { id: string; scopes: unknown } | undefined;
  if (row === undefined) return { state: "needs_gmail" };
  if (!hasCalendarScopes(row.scopes)) return { state: "needs_permission" };
  return { state: "ready", accountId: row.id };
}

export async function usesImapMailbox(
  db: DbOrTx,
  userId: string,
  signal: AbortSignal,
): Promise<boolean> {
  signal.throwIfAborted();
  const res = await db.execute(sql`
    SELECT 1 FROM email_accounts
    WHERE user_id = ${userId} AND kind = 'personal' AND provider = ${EMAIL_PROVIDER_KIND.imap}
  `);
  signal.throwIfAborted();
  return res.rows.length > 0;
}
