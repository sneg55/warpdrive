import { eq } from "drizzle-orm";
import { z } from "zod";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { emailMessageAttachments, emailMessages, emailThreads } from "@/db/schema";
import type { AuthUser } from "@/features/permissions/types";
import { err, ok, type Result } from "@/types/result";
import { canSeeEmail } from "./emailVisibility";
import type { MailProvider } from "./provider/types";

export interface AttachmentDownloadDeps {
  resolveClient: (
    accountId: string,
    signal: AbortSignal,
  ) => Promise<Result<MailProvider, AppError>>;
}

export interface AttachmentDownload {
  filename: string;
  mimeType: string;
  bytes: Buffer;
}

const attachmentIdSchema = z.string().uuid();

function denied(): AppError {
  return new AppError(ERROR_IDS.GMAIL_ATTACHMENT_DENIED, "attachment not found", {});
}

export async function resolveAttachmentDownload(
  db: Db,
  deps: AttachmentDownloadDeps,
  args: { actor: AuthUser; attachmentId: string },
  signal: AbortSignal,
): Promise<Result<AttachmentDownload, AppError>> {
  signal.throwIfAborted();

  const parsedId = attachmentIdSchema.safeParse(args.attachmentId);
  if (!parsedId.success) {
    return err(
      new AppError(ERROR_IDS.GMAIL_ATTACHMENT_INPUT_INVALID, "attachmentId must be a uuid", {}),
    );
  }

  const rows = await db
    .select({
      filename: emailMessageAttachments.filename,
      mimeType: emailMessageAttachments.mimeType,
      providerAttachmentId: emailMessageAttachments.providerAttachmentId,
      providerMessageId: emailMessages.providerMessageId,
      providerFolder: emailMessages.providerFolder,
      providerUid: emailMessages.providerUid,
      accountId: emailThreads.accountId,
      visibility: emailThreads.visibility,
      dealId: emailThreads.dealId,
      personId: emailThreads.personId,
    })
    .from(emailMessageAttachments)
    .innerJoin(emailMessages, eq(emailMessages.id, emailMessageAttachments.messageId))
    .innerJoin(emailThreads, eq(emailThreads.id, emailMessages.threadId))
    .where(eq(emailMessageAttachments.id, parsedId.data));
  signal.throwIfAborted();

  const row = rows[0];
  if (row === undefined) return err(denied());

  const visible = await canSeeEmail(
    db,
    args.actor,
    {
      accountId: row.accountId,
      visibility: row.visibility,
      dealId: row.dealId,
      personId: row.personId,
    },
    signal,
  );
  if (!visible) return err(denied());

  const provider = await deps.resolveClient(row.accountId, signal);
  if (!provider.ok) return provider;

  const data = await provider.value.getAttachment({
    messageId: row.providerMessageId,
    attachmentId: row.providerAttachmentId,
    providerFolder: row.providerFolder,
    providerUid: row.providerUid,
    signal,
  });
  if (!data.ok) return data;

  return ok({
    filename: row.filename,
    mimeType: row.mimeType,
    bytes: Buffer.from(data.value.dataBase64, "base64url"),
  });
}
