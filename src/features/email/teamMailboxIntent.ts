import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import {
  TEAM_MAILBOX_INTENT_MAX_AGE,
  TEAM_MAILBOX_INTENT_PREFIX,
  TEAM_MAILBOX_RECONNECT_INTENT_SEGMENT,
} from "@/constants/teamMailbox";
import type { Db } from "@/db/client";
import { err, ok, type Result } from "@/types/result";
import { assertTeamMailboxAdmin, readTeamMailboxAddress } from "./teamMailboxConnect";

const RECONNECT_STATE_PREFIX = `${TEAM_MAILBOX_INTENT_PREFIX}${TEAM_MAILBOX_RECONNECT_INTENT_SEGMENT}`;

export interface TeamMailboxIntent {
  backfillDays: number;
  reconnectAccountId: string | null;
}

function reconnectTargetOf(state: string): Result<string | null, AppError> {
  if (!state.startsWith(RECONNECT_STATE_PREFIX)) return ok(null);
  const parts = state.slice(RECONNECT_STATE_PREFIX.length).split(".");
  const target = z.uuid().safeParse(parts[0]);
  const nonce = z.uuid().safeParse(parts[1]);
  if (parts.length !== 2 || !target.success || !nonce.success)
    return err(
      new AppError(ERROR_IDS.GMAIL_TEAM_MAILBOX_INPUT_INVALID, "malformed reconnect state", {}),
    );
  return ok(target.data);
}

async function stateFor(
  db: Db,
  reconnectAccountId: string | undefined,
  signal: AbortSignal,
): Promise<Result<string, AppError>> {
  if (reconnectAccountId === undefined) return ok(`${TEAM_MAILBOX_INTENT_PREFIX}${randomUUID()}`);
  const address = await readTeamMailboxAddress(db, reconnectAccountId, signal);
  if (address === null)
    return err(new AppError(ERROR_IDS.EMAIL_MAILBOX_NOT_FOUND, "team mailbox not found", {}));
  return ok(`${RECONNECT_STATE_PREFIX}${reconnectAccountId}.${randomUUID()}`);
}

export async function createTeamMailboxIntent(
  db: Db,
  args: {
    actorId: string;
    sessionId: string;
    backfillDays: number;
    reconnectAccountId?: string;
  },
  signal: AbortSignal,
): Promise<Result<string, AppError>> {
  const allowed = await assertTeamMailboxAdmin(db, args.actorId, signal);
  if (!allowed.ok) return allowed;
  const stateResult = await stateFor(db, args.reconnectAccountId, signal);
  if (!stateResult.ok) return stateResult;
  const state = stateResult.value;
  const result =
    await db.execute(sql`INSERT INTO email_oauth_intents (state, session_id, backfill_days, expires_at)
    SELECT ${state}, id, ${args.backfillDays}, now() + ${TEAM_MAILBOX_INTENT_MAX_AGE} * interval '1 second'
    FROM sessions WHERE id=${args.sessionId} AND user_id=${args.actorId} AND revoked_at IS NULL AND expires_at>now() RETURNING state`);
  signal.throwIfAborted();
  return result.rows.length > 0
    ? ok(state)
    : err(new AppError(ERROR_IDS.AUTH_SESSION_DEAD, "session not found", {}));
}

export async function consumeTeamMailboxIntent(
  db: Db,
  state: string,
  sessionId: string,
  signal: AbortSignal,
): Promise<TeamMailboxIntent | null> {
  signal.throwIfAborted();
  const result = await db.execute(
    sql`DELETE FROM email_oauth_intents WHERE state=${state} AND session_id=${sessionId} AND expires_at>now() RETURNING backfill_days`,
  );
  signal.throwIfAborted();
  const row = result.rows[0] as { backfill_days: number } | undefined;
  if (row === undefined) return null;
  const target = reconnectTargetOf(state);
  return target.ok ? { backfillDays: row.backfill_days, reconnectAccountId: target.value } : null;
}
