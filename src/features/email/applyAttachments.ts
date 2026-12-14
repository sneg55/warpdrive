import { sql } from "drizzle-orm";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import type { ParsedMessage } from "./mimeParse";

async function hasAttachmentRows(tx: DbOrTx, messageId: string): Promise<boolean> {
  const rows = await tx.execute(
    sql`SELECT 1 FROM email_message_attachments WHERE message_id=${messageId} LIMIT 1`,
  );
  return rows.rows.length > 0;
}

export async function storeAppliedAttachments(
  tx: DbOrTx,
  args: { accountId: string; messageId: string; messageIsNew: boolean; signal: AbortSignal },
  attachments: ParsedMessage["attachments"],
): Promise<void> {
  if (attachments.length === 0) return;
  if (!args.messageIsNew && (await hasAttachmentRows(tx, args.messageId))) return;
  args.signal.throwIfAborted();
  for (const a of attachments) {
    await tx.execute(sql`
        INSERT INTO email_message_attachments (message_id, account_id, provider_attachment_id, filename, mime_type, size_bytes)
        SELECT ${args.messageId}, ${args.accountId}, ${a.providerAttachmentId}, ${a.filename}, ${a.mimeType}, ${a.sizeBytes}
        WHERE NOT EXISTS (
          SELECT 1 FROM email_message_attachments
          WHERE message_id=${args.messageId} AND provider_attachment_id=${a.providerAttachmentId}
        )
      `);
    args.signal.throwIfAborted();
  }
}
