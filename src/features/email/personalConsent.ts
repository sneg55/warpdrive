import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { env } from "@/config/env";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { hasCalendarScopes } from "@/features/scheduling/google/connect";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { buildAuthUrl, GMAIL_OAUTH_STATE_COOKIE } from "./oauth";

const STATE_COOKIE_MAX_AGE_SECONDS = 600;

export function consentUnavailable(): AppError | null {
  if (env.googleConfigured) return null;
  return new AppError(ERROR_IDS.GMAIL_NOT_CONFIGURED, "Google OAuth is not configured", {});
}

export async function mailboxHadCalendar(
  db: DbOrTx,
  userId: string,
  signal: AbortSignal,
): Promise<boolean> {
  signal.throwIfAborted();
  const res = await db.execute(
    sql`SELECT scopes FROM email_accounts WHERE user_id = ${userId} AND kind = 'personal'`,
  );
  signal.throwIfAborted();
  const row = res.rows[0] as { scopes: unknown } | undefined;
  return hasCalendarScopes(row?.scopes);
}

export async function startPersonalConsent(
  args: { userId: string; calendar: boolean; statePrefix: string },
  signal: AbortSignal,
): Promise<{ url: string }> {
  const state = `${args.statePrefix}${randomUUID()}`;
  const jar = await cookies();
  signal.throwIfAborted();
  jar.set(GMAIL_OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: STATE_COOKIE_MAX_AGE_SECONDS,
  });
  return { url: buildAuthUrl({ userId: args.userId, state, calendar: args.calendar }) };
}
