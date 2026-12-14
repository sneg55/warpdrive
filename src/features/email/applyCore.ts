import { sql } from "drizzle-orm";
import { wsChannel } from "@/constants/wsChannels";
import type { Db } from "@/db/client";
import { notifyDealEmailReceived } from "@/features/notifications/wire";
import type { AuthUser } from "@/features/permissions/types";
import { publishEvent } from "@/server/notify";
import { upsertAppliedThread } from "./applyThread";
import { mailboxVisibility } from "./mailboxVisibility";
import { sanitizeParsedMessage } from "./messageSanitize";
import type { ParsedMessage } from "./mimeParse";

export interface ApplyArgs {
  db: Db;
  accountId: string;
  owner?: AuthUser;
  importedAt?: Date;
  signal: AbortSignal;
  touchedThreadIds?: Set<string>;
}

interface DealEmailArrival {
  dealId: string;
  threadId: string;
  messageId: string;
  subject: string | null;
  fromEmail: string;
}

export interface ApplyContext {
  mailbox: { email_address: string; kind: string };
  visible: Awaited<ReturnType<typeof mailboxVisibility>>;
  recipients: { user_id: string }[];
  arrivals: DealEmailArrival[];
}

export async function loadApplyContext(args: ApplyArgs): Promise<ApplyContext | null> {
  const account = await args.db.execute(
    sql`SELECT email_address, kind FROM email_accounts WHERE id=${args.accountId}`,
  );
  args.signal.throwIfAborted();
  const mailbox = account.rows[0] as { email_address: string; kind: string } | undefined;
  if (mailbox === undefined) return null;
  const visible = await mailboxVisibility(args.db, args.accountId, args.signal);
  const recipientRows =
    await args.db.execute(sql`SELECT user_id FROM email_accounts WHERE id=${args.accountId} AND user_id IS NOT NULL
    UNION SELECT user_id FROM email_account_members WHERE account_id=${args.accountId}`);
  args.signal.throwIfAborted();
  const recipients = recipientRows.rows as { user_id: string }[];
  return { mailbox, visible, recipients, arrivals: [] };
}

export async function applyOne(
  args: ApplyArgs,
  ctx: ApplyContext,
  parsedMessage: ParsedMessage,
): Promise<boolean> {
  const parsed = sanitizeParsedMessage(parsedMessage);
  const { mailbox, visible, recipients } = ctx;
  const ownAddress = mailbox.email_address;
  args.touchedThreadIds?.add(parsed.threadId);

  const inserted = await args.db.transaction(async (tx) => {
    const thread = await upsertAppliedThread(
      tx,
      { accountId: args.accountId, visible, importedAt: args.importedAt, signal: args.signal },
      parsed,
    );
    const direction =
      parsed.direction ??
      (mailbox.kind === "team" && isSelfSent(parsed.fromEmail, ownAddress)
        ? "outbound"
        : "inbound");
    const threadId = thread.id;
    const msgRows = await tx.execute(sql`
        INSERT INTO email_messages
          (thread_id, account_id, provider_message_id, direction, from_email, from_name, to_emails, cc_emails, subject, snippet, body_html, body_text, sent_at, provider_folder, provider_uid, provider_references, provider_in_reply_to)
        VALUES (
          ${threadId}, ${args.accountId}, ${parsed.providerMessageId}, ${direction}, ${parsed.fromEmail}, ${parsed.fromName},
          ${JSON.stringify(parsed.toEmails)}::jsonb, ${JSON.stringify(parsed.ccEmails)}::jsonb,
          ${parsed.subject}, ${parsed.snippet}, ${parsed.bodyHtml}, ${parsed.bodyText}, ${parsed.sentAt},
          ${parsed.providerFolder ?? null}, ${parsed.providerUid ?? null},
          ${parsed.providerReferences ?? null}, ${parsed.providerInReplyTo ?? null}
        )
        ON CONFLICT (account_id, provider_message_id) DO NOTHING
        RETURNING id
      `);
    args.signal.throwIfAborted();
    const insertedRow = msgRows.rows[0] as { id: string } | undefined;
    const inserted = insertedRow !== undefined;
    let row = insertedRow;
    if (row === undefined) {
      const updated = await tx.execute(sql`
        UPDATE email_messages SET
          provider_folder = CASE
            WHEN provider_folder IS NULL AND provider_uid IS NULL
              AND ${parsed.providerFolder ?? null}::text IS NOT NULL
              AND ${parsed.providerUid ?? null}::bigint IS NOT NULL
            THEN ${parsed.providerFolder ?? null}::text
            ELSE provider_folder
          END,
          provider_uid = CASE
            WHEN provider_folder IS NULL AND provider_uid IS NULL
              AND ${parsed.providerFolder ?? null}::text IS NOT NULL
              AND ${parsed.providerUid ?? null}::bigint IS NOT NULL
            THEN ${parsed.providerUid ?? null}::bigint
            ELSE provider_uid
          END,
          provider_references = COALESCE(provider_references, ${parsed.providerReferences ?? null}),
          provider_in_reply_to = COALESCE(provider_in_reply_to, ${parsed.providerInReplyTo ?? null})
        WHERE account_id=${args.accountId} AND provider_message_id=${parsed.providerMessageId}
        RETURNING id
      `);
      args.signal.throwIfAborted();
      row = updated.rows[0] as { id: string } | undefined;
    }
    if (row === undefined) return false;

    if (inserted && mailbox.kind === "team" && direction === "inbound") {
      const isNewArrival =
        args.importedAt === undefined ||
        (parsed.sentAt !== null && parsed.sentAt > args.importedAt);
      await tx.execute(
        sql`UPDATE email_threads SET last_inbound_at=GREATEST(last_inbound_at, ${parsed.sentAt}), archived_at=${isNewArrival ? sql`NULL` : sql`archived_at`} WHERE id=${threadId}`,
      );
      args.signal.throwIfAborted();
    }
    for (const a of parsed.attachments) {
      await tx.execute(sql`
          INSERT INTO email_message_attachments (message_id, account_id, provider_attachment_id, filename, mime_type, size_bytes)
          SELECT ${row.id}, ${args.accountId}, ${a.providerAttachmentId}, ${a.filename}, ${a.mimeType}, ${a.sizeBytes}
          WHERE NOT EXISTS (
            SELECT 1 FROM email_message_attachments
            WHERE message_id=${row.id} AND provider_attachment_id=${a.providerAttachmentId}
          )
        `);
      args.signal.throwIfAborted();
    }

    if (!inserted) return false;

    for (const recipient of recipients)
      await publishEvent(
        tx,
        {
          v: 1,
          channel: wsChannel.user(recipient.user_id),
          ts: new Date().toISOString(),
          actorId: null,
          type: "email_arrived",
          data: { messageId: row.id, threadId, accountId: args.accountId },
        },
        args.signal,
      );

    const arrived =
      parsed.direction === undefined
        ? isSelfSent(parsed.fromEmail, ownAddress) === false
        : parsed.direction === "inbound";
    if (thread.dealId !== null && arrived) {
      ctx.arrivals.push({
        dealId: thread.dealId,
        threadId,
        messageId: row.id,
        subject: parsed.subject,
        fromEmail: parsed.fromEmail,
      });
    }
    return true;
  });

  args.signal.throwIfAborted();
  return inserted;
}

function isSelfSent(fromEmail: string, ownAddress: string | null): boolean {
  if (ownAddress === null) return false;
  return fromEmail.trim().toLowerCase() === ownAddress.trim().toLowerCase();
}

export async function notifyArrivals(
  db: Db,
  arrivals: DealEmailArrival[],
  signal: AbortSignal,
): Promise<void> {
  for (const a of arrivals) {
    try {
      await notifyDealEmailReceived(db, { ...a, signal });
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") throw err;
      console.warn("notifyDealEmailReceived failed (best-effort)", { messageId: a.messageId, err });
    }
  }
}
