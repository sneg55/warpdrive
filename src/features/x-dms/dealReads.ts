import { sql } from "drizzle-orm";
import type { AppError } from "@/constants/errorIds";
import { X_DEAL_CONVERSATION_LIMIT, X_SNIPPET_LENGTH } from "@/constants/xDms";
import type { Db } from "@/db/client";
import { canSeeLinkedDeal, canSeeLinkedPerson } from "@/features/email/emailVisibility";
import type { PermSetUser } from "@/features/permissions/effective";
import { err, ok, type Result } from "@/types/result";
import { memberOf, xAccountNotFound } from "./access";
import { isoUtc, keysUnlockedPredicate, shownMessage } from "./conversationRow";
import type { DealXConversation, DealXMessages } from "./dealTypes";
import { xHandlesFromCustomFields } from "./personHandles";
import { readConversationMessages } from "./reads";

interface DealConversationSqlRow {
  id: string;
  account_id: string;
  account_username: string;
  participant_username: string | null;
  participant_name: string | null;
  participant_avatar_url: string | null;
  encrypted: boolean;
  snippet: string | null;
  last_message_at: string;
  message_count: number;
  is_member: boolean;
  archived: boolean;
}

async function dealPersonHandles(
  db: Db,
  actor: PermSetUser,
  dealId: string,
  signal: AbortSignal,
): Promise<string[]> {
  if (!(await canSeeLinkedDeal(db, actor, dealId, signal))) return [];
  const row = (
    await db.execute(sql`SELECT p.id, p.custom_fields FROM deals d
      JOIN persons p ON p.id = d.person_id AND p.deleted_at IS NULL
      WHERE d.id = ${dealId}::uuid`)
  ).rows[0] as { id: string; custom_fields: unknown } | undefined;
  signal.throwIfAborted();
  if (row === undefined || !(await canSeeLinkedPerson(db, actor, row.id, signal))) return [];
  return xHandlesFromCustomFields(row.custom_fields);
}

async function matchedConversations(
  db: Db,
  actor: PermSetUser,
  args: { dealId: string; conversationId?: string },
  signal: AbortSignal,
): Promise<DealConversationSqlRow[]> {
  const handles = await dealPersonHandles(db, actor, args.dealId, signal);
  if (handles.length === 0) return [];
  const only =
    args.conversationId === undefined ? sql`true` : sql`c.id = ${args.conversationId}::uuid`;
  const rows = await db.execute(sql`SELECT c.id, c.account_id, a.username AS account_username,
      c.participant_username, c.participant_name, c.participant_avatar_url, c.encrypted,
      CASE WHEN c.encrypted AND NOT ${keysUnlockedPredicate} THEN NULL ELSE (
        SELECT left(s.text, ${X_SNIPPET_LENGTH}) FROM x_messages s
        WHERE s.conversation_id = c.id AND ${shownMessage(sql`s`)}
        ORDER BY s.sent_at DESC, s.id DESC LIMIT 1
      ) END AS snippet,
      ${isoUtc(sql`c.last_message_at`)} AS last_message_at,
      (SELECT count(*)::int FROM x_messages m WHERE m.conversation_id = c.id) AS message_count,
      ${memberOf(actor.id, sql`c.account_id`)} AS is_member,
      c.archived_at IS NOT NULL AS archived
    FROM x_conversations c JOIN x_accounts a ON a.id = c.account_id
    WHERE lower(c.participant_username) = ANY(${sql.param(handles)}::text[])
      AND c.last_message_at IS NOT NULL AND ${only}
    ORDER BY c.last_message_at DESC, c.id DESC
    LIMIT ${X_DEAL_CONVERSATION_LIMIT}`);
  signal.throwIfAborted();
  return rows.rows as unknown as DealConversationSqlRow[];
}

function toDealConversation(r: DealConversationSqlRow): DealXConversation {
  return {
    id: r.id,
    accountId: r.account_id,
    accountUsername: r.account_username,
    participantUsername: r.participant_username,
    participantName: r.participant_name,
    participantAvatarUrl: r.participant_avatar_url,
    encrypted: r.encrypted,
    snippet: r.snippet,
    lastMessageAt: r.last_message_at,
    messageCount: Number(r.message_count),
    isMember: r.is_member,
    archived: r.archived,
  };
}

export async function listDealXConversations(
  db: Db,
  actor: PermSetUser,
  dealId: string,
  signal: AbortSignal,
): Promise<DealXConversation[]> {
  return (await matchedConversations(db, actor, { dealId }, signal)).map(toDealConversation);
}

export async function getDealXMessages(
  db: Db,
  actor: PermSetUser,
  args: { dealId: string; conversationId: string },
  signal: AbortSignal,
): Promise<Result<DealXMessages, AppError>> {
  const [row] = await matchedConversations(db, actor, args, signal);
  if (row === undefined) return err(xAccountNotFound({ conversationId: args.conversationId }));
  return ok({
    encrypted: row.encrypted,
    messages: await readConversationMessages(db, row.id, signal),
  });
}
