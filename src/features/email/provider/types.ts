import type { AppError } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import type { Result } from "@/types/result";
import type { MimeAttachment } from "../mime";
import type { ParsedMessage } from "../mimeParse";
import type { ReplyThreadHeaders } from "../replyHeaders";

export type ProviderKind = "gmail" | "agentic_inbox" | "imap";

export interface MailProviderCapabilities {
  canTrash: boolean;
  maxRecipients: number | null;
  savesSentCopy: boolean;
  idempotentSend: boolean;
}

export interface OutboundMessage {
  from: string;
  fromName: string | null;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  html: string | null;
  text: string | null;
  messageIdHeader: string;
  inReplyTo?: string;
  references?: string;
  providerThreadId: string | null;
  attachments: MimeAttachment[];
  attemptId: string;
}

export type ProviderSendOutcome =
  | {
      kind: "sent";
      providerMessageId: string;
      providerThreadId: string;
      messageIdHeader?: string;
      rejectedRecipients?: string[];
    }
  | { kind: "rejected"; error: AppError }
  | { kind: "unknown"; error: AppError }
  | { kind: "retry_later"; notBefore: Date | null; error: AppError };

export interface MailProvider {
  kind: ProviderKind;
  capabilities: MailProviderCapabilities;
  sync(
    db: Db,
    args: { accountId: string; signal: AbortSignal },
  ): Promise<Result<{ applied: number }, AppError>>;
  backfill(
    db: Db,
    args: { accountId: string; sinceDays: number; signal: AbortSignal },
  ): Promise<Result<{ done: boolean }, AppError>>;
  trashThread(args: {
    providerThreadId: string;
    signal: AbortSignal;
  }): Promise<Result<undefined, AppError>>;
  findSentByMessageIdHeader(args: {
    messageIdHeader: string;
    signal: AbortSignal;
  }): Promise<Result<string | null, AppError>>;
  fetchParsed(a: {
    id: string;
    signal: AbortSignal;
  }): Promise<Result<ParsedMessage | null, AppError>>;
  replyHeaders(a: {
    parentProviderMessageId: string;
    parentReferences: string | null;
    signal: AbortSignal;
  }): Promise<ReplyThreadHeaders>;
  send(a: {
    message: OutboundMessage;
    signal: AbortSignal;
  }): Promise<Result<ProviderSendOutcome, AppError>>;
  sentCopy(a: {
    providerMessageId: string;
    signal: AbortSignal;
  }): Promise<Result<{ threadId: string; snippet: string | null }, AppError>>;
  getAttachment(a: {
    messageId: string;
    attachmentId: string;
    providerFolder: string | null;
    providerUid: number | null;
    signal: AbortSignal;
  }): Promise<Result<{ dataBase64: string }, AppError>>;
}
