import { EMAIL_PROVIDER_KIND, GMAIL_DRAFT_LABEL } from "@/constants/email";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { err, ok } from "@/types/result";
import { attachmentHandle } from "../attachmentParse";
import { backfillGmailPage, type ListBackfillThreads } from "../gmailBackfill";
import type { GmailClient } from "../gmailClient";
import { messageGoneFromMailbox } from "../messageGone";
import { buildMime, toRawBase64 } from "../mime";
import { parseGmailMessage } from "../mimeParse";
import { replyThreadHeaders } from "../replyHeaders";
import { syncMailbox } from "../sync";
import { PROVIDER_CAPABILITIES } from "./capabilities";
import type { MailProvider, OutboundMessage } from "./types";

function isDefiniteRejection(error: AppError): boolean {
  const status = error.context?.status;
  return typeof status === "number" && status >= 400 && status < 500;
}

function mimeFor(message: OutboundMessage): string {
  return buildMime({
    from: message.from,
    to: message.to,
    cc: message.cc,
    bcc: message.bcc,
    subject: message.subject,
    html: message.html ?? "",
    text: message.text ?? undefined,
    messageId: message.messageIdHeader,
    inReplyTo: message.inReplyTo,
    references: message.references,
    attachments: message.attachments.length > 0 ? message.attachments : undefined,
  });
}

export function gmailProvider(
  client: GmailClient,
  listThreads?: ListBackfillThreads,
): MailProvider {
  const provider: MailProvider = {
    kind: EMAIL_PROVIDER_KIND.gmail,
    capabilities: PROVIDER_CAPABILITIES.gmail,

    sync(db, args) {
      return syncMailbox(db, {
        accountId: args.accountId,
        gmail: client,
        provider,
        signal: args.signal,
      });
    },

    async backfill(db, args) {
      if (listThreads === undefined)
        return err(
          new AppError(
            ERROR_IDS.EMAIL_PROVIDER_BACKFILL_UNAVAILABLE,
            "backfill thread lister not configured",
            { accountId: args.accountId },
          ),
        );
      return backfillGmailPage(db, {
        accountId: args.accountId,
        client,
        listThreads,
        sinceDays: args.sinceDays,
        provider,
        signal: args.signal,
      });
    },

    async trashThread({ providerThreadId, signal }) {
      const trashed = await client.trashThread({ threadId: providerThreadId, signal });
      signal.throwIfAborted();
      if (!trashed.ok) return trashed;
      return ok(undefined);
    },

    async findSentByMessageIdHeader({ messageIdHeader, signal }) {
      const found = await client.searchByRfc822({ messageIdHeader, signal });
      signal.throwIfAborted();
      if (!found.ok) return found;
      return ok(found.value.messages[0]?.id ?? null);
    },

    async fetchParsed({ id, signal }) {
      const fetched = await client.getMessage({ id, signal });
      signal.throwIfAborted();
      if (!fetched.ok) {
        if (messageGoneFromMailbox(fetched.error)) return ok(null);
        return fetched;
      }
      if (fetched.value.labelIds.includes(GMAIL_DRAFT_LABEL)) return ok(null);
      return ok(parseGmailMessage(fetched.value));
    },

    async replyHeaders({ parentProviderMessageId, signal }) {
      const parent = await client.getMessage({ id: parentProviderMessageId, signal });
      signal.throwIfAborted();
      if (!parent.ok) return {};
      return replyThreadHeaders(parent.value);
    },

    async send({ message, signal }) {
      const sent = await client.sendRaw({
        rawBase64: toRawBase64(mimeFor(message)),
        threadId: message.providerThreadId ?? undefined,
        signal,
      });
      signal.throwIfAborted();
      if (!sent.ok) {
        return ok(
          isDefiniteRejection(sent.error)
            ? { kind: "rejected", error: sent.error }
            : { kind: "unknown", error: sent.error },
        );
      }
      return ok({
        kind: "sent",
        providerMessageId: sent.value.id,
        providerThreadId: sent.value.threadId,
      });
    },

    async sentCopy({ providerMessageId, signal }) {
      const fetched = await client.getMessage({ id: providerMessageId, signal });
      signal.throwIfAborted();
      if (!fetched.ok) return fetched;
      return ok({ threadId: fetched.value.threadId, snippet: fetched.value.snippet ?? null });
    },

    async getAttachment({ messageId, attachmentId, signal }) {
      const fetched = await client.getMessage({ id: messageId, signal });
      signal.throwIfAborted();
      const handle = fetched.ok ? attachmentHandle(fetched.value.payload, attachmentId) : null;
      return client.getAttachment({
        messageId,
        attachmentId: handle ?? attachmentId,
        signal,
      });
    },
  };
  return provider;
}
