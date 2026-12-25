import { sql } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import type { AuthUser } from "@/features/permissions/types";
import { err, ok, type Result } from "@/types/result";
import { canSeeLinkedDeal, canSeeLinkedPerson } from "./emailVisibility";
import { resolveOutboundLink } from "./linking";
import type { MailProvider } from "./provider/types";
import type { SendEmailInput } from "./send";
import { publishTeamThreadUpdated } from "./teamMailboxEvents";

interface OutboundLinkContext {
  owner: AuthUser;
  recipients: string[];
  explicitPersonId: string | null;
  explicitDealId: string | null;
}

export async function outboundCopyDetails(
  provider: Pick<MailProvider, "capabilities" | "sentCopy">,
  providerMessageId: string,
  providerThreadId: string | null,
  signal: AbortSignal,
): Promise<Result<{ threadId: string; snippet: string | null }, AppError>> {
  if (!provider.capabilities.savesSentCopy) {
    return ok({ threadId: providerThreadId ?? providerMessageId, snippet: null });
  }
  return provider.sentCopy({ providerMessageId, signal });
}

export interface StoreOutboundArgs {
  sentByUserId?: string;
  accountId: string;
  fromEmail: string;
  providerMessageId: string;
  providerThreadId?: string | null;
  input: SendEmailInput;
  resolvedTrackingEnabled: boolean;
  bodyHtml: string;
  provider: MailProvider;
  link?: OutboundLinkContext;
  visibility?: "private" | "shared" | null;
  signal: AbortSignal;
}

export async function storeOutboundCopy(
  db: Db,
  args: StoreOutboundArgs,
): Promise<Result<{ messageId: string }, AppError>> {
  const fetched = await outboundCopyDetails(
    args.provider,
    args.providerMessageId,
    args.providerThreadId ?? null,
    args.signal,
  );
  args.signal.throwIfAborted();
  if (!fetched.ok) return fetched;
  const providerThreadId = fetched.value.threadId;
  const snippet = fetched.value.snippet;

  return db.transaction(async (tx) => {
    const thread = await upsertThread(tx, {
      accountId: args.accountId,
      providerThreadId,
      subject: args.input.subject,
      fromEmail: args.fromEmail,
      link: args.link,
      visibility: args.visibility,
      signal: args.signal,
    });
    if (!thread.ok) return thread;
    const localThreadId = thread.value;

    const inserted = await tx.execute(sql`
    INSERT INTO email_messages
      (thread_id, account_id, provider_message_id, direction, from_email, to_emails, cc_emails, subject, snippet, body_html, sent_at, tracking_enabled, sent_by_user_id)
    VALUES (
      ${localThreadId}, ${args.accountId}, ${args.providerMessageId}, 'outbound', ${args.fromEmail},
      ${JSON.stringify(args.input.to)}::jsonb, ${JSON.stringify(args.input.cc ?? [])}::jsonb,
      ${args.input.subject}, ${snippet}, ${args.bodyHtml}, now(), ${args.resolvedTrackingEnabled}, COALESCE(${args.sentByUserId ?? null}::uuid, (SELECT user_id FROM email_accounts WHERE id=${args.accountId}))
    )
    ON CONFLICT (account_id, provider_message_id) DO UPDATE SET snippet=EXCLUDED.snippet, direction='outbound', sent_by_user_id=EXCLUDED.sent_by_user_id
    RETURNING id
  `);
    args.signal.throwIfAborted();
    const row = inserted.rows[0] as { id: string } | undefined;
    if (row === undefined) {
      return err(
        new AppError(ERROR_IDS.DB_INSERT_FAILED, "outbound copy insert returned no row", {}),
      );
    }
    await publishTeamThreadUpdated(tx, localThreadId, args.sentByUserId ?? null, args.signal);
    return ok({ messageId: row.id });
  });
}

async function resolveNewThreadLink(
  db: Db,
  fromEmail: string,
  link: OutboundLinkContext,
  signal: AbortSignal,
): Promise<{ personId: string | null; dealId: string | null }> {
  let personId: string | null = null;
  let dealId: string | null = null;
  if (
    link.explicitPersonId !== null &&
    (await canSeeLinkedPerson(db, link.owner, link.explicitPersonId, signal))
  ) {
    personId = link.explicitPersonId;
  }
  if (
    link.explicitDealId !== null &&
    (await canSeeLinkedDeal(db, link.owner, link.explicitDealId, signal))
  ) {
    dealId = link.explicitDealId;
  }
  if (personId === null || dealId === null) {
    const outcome = await resolveOutboundLink(
      db,
      { owner: link.owner, fromEmail, recipients: link.recipients },
      signal,
    );
    if (outcome.kind === "linked") {
      if (personId === null) personId = outcome.personId;
      if (dealId === null) dealId = outcome.dealId;
    }
  }
  return { personId, dealId };
}

async function upsertThread(
  db: Db,
  args: {
    accountId: string;
    providerThreadId: string;
    subject: string;
    fromEmail: string;
    link: OutboundLinkContext | undefined;
    visibility?: "private" | "shared" | null;
    signal: AbortSignal;
  },
): Promise<Result<string, AppError>> {
  const madePrivate = args.visibility === "private";
  const existing = await db.execute(
    sql`SELECT id FROM email_threads WHERE account_id=${args.accountId} AND provider_thread_id=${args.providerThreadId}`,
  );
  args.signal.throwIfAborted();
  const found = existing.rows[0] as { id: string } | undefined;
  if (found !== undefined) {
    await db.execute(sql`
      UPDATE email_threads SET updated_at=now(),
        visibility = CASE WHEN ${madePrivate} THEN 'private'::email_visibility ELSE visibility END
      WHERE id=${found.id}
    `);
    args.signal.throwIfAborted();
    return ok(found.id);
  }

  const { personId, dealId } =
    args.link === undefined
      ? { personId: null, dealId: null }
      : await resolveNewThreadLink(db, args.fromEmail, args.link, args.signal);

  const created = await db.execute(sql`
    INSERT INTO email_threads (provider_thread_id, account_id, subject, person_id, deal_id, visibility, last_message_at)
    VALUES (
      ${args.providerThreadId}, ${args.accountId}, ${args.subject}, ${personId}, ${dealId},
      ${args.visibility ?? "shared"}::email_visibility, now()
    )
    ON CONFLICT (account_id, provider_thread_id) DO UPDATE SET updated_at=now(),
      visibility = CASE WHEN ${madePrivate} THEN 'private'::email_visibility ELSE email_threads.visibility END
    RETURNING id
  `);
  args.signal.throwIfAborted();
  const row = created.rows[0] as { id: string } | undefined;
  if (row === undefined) {
    return err(
      new AppError(ERROR_IDS.DB_INSERT_FAILED, "email_threads upsert returned no row", {
        providerThreadId: args.providerThreadId,
      }),
    );
  }
  return ok(row.id);
}
