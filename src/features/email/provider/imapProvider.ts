import PostalMime from "postal-mime";
import { EMAIL_PROVIDER_KIND } from "@/constants/email";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { err, ok } from "@/types/result";
import { backfillImapMailbox } from "../imapBackfill";
import { buildImapOutbound, sendViaSmtp } from "../imapSend";
import { syncImapMailbox } from "../imapSync";
import { trashImapThread } from "../imapTrash";
import { capabilitiesFor } from "./capabilities";
import { openImapSession } from "./imapClient";
import { bareMessageId, imapReplyHeaders, parseImapSource } from "./imapParse";
import {
  attachmentBytes,
  fallbackIdentityMatches,
  type ImapProviderConfig,
  type ImapProviderDeps,
  parseMailRef,
  smtpFailure,
  toBase64Url,
  unavailable,
  withSession,
} from "./imapProviderSupport";
import type { MailProvider } from "./types";

export type { ImapFolders, ImapProviderConfig, ImapProviderDeps } from "./imapProviderSupport";

const defaultDeps: ImapProviderDeps = { openSession: openImapSession, sendSmtp: sendViaSmtp };

export function imapProvider(
  config: ImapProviderConfig,
  deps: ImapProviderDeps = defaultDeps,
): MailProvider {
  const capabilities = capabilitiesFor(EMAIL_PROVIDER_KIND.imap, config.storedCapabilities);
  return {
    kind: EMAIL_PROVIDER_KIND.imap,
    capabilities,
    sync(db, args) {
      return syncImapMailbox(db, {
        accountId: args.accountId,
        credentials: config.credentials,
        host: config.host,
        signal: args.signal,
      });
    },
    backfill(db, args) {
      return backfillImapMailbox(
        db,
        {
          accountId: args.accountId,
          credentials: config.credentials,
          host: config.host,
          folders: config.folders,
          sinceDays: args.sinceDays,
          signal: args.signal,
        },
        { openSession: deps.openSession },
      );
    },
    async trashThread({ providerThreadId, signal }) {
      const ran = await withSession(config, deps, signal, (session) =>
        trashImapThread(
          session,
          {
            inboxFolder: config.folders.inbox,
            sentFolder: config.folders.sent,
            trashFolder: config.folders.trash,
            rootMessageId: providerThreadId,
          },
          signal,
        ),
      );
      if (!ran.ok) return ran;
      return ok(undefined);
    },
    async findSentByMessageIdHeader({ messageIdHeader, signal }) {
      const sentFolder = config.folders.sent;
      if (sentFolder === null) return ok(null);
      const ran = await withSession(config, deps, signal, (session) =>
        session.searchByMessageId(sentFolder, messageIdHeader, signal),
      );
      if (!ran.ok) return ran;
      return ok(ran.value[0] === undefined ? null : bareMessageId(messageIdHeader));
    },
    async fetchParsed({ id, signal }) {
      const parsed = parseMailRef(id);
      if (parsed === null) return unavailable("message fetch");
      const ran = await withSession(config, deps, signal, (session) =>
        session.fetchOne(parsed.folder, parsed.uid, signal),
      );
      if (!ran.ok) return ran;
      if (ran.value === null) return ok(null);
      return ok(
        await parseImapSource({
          folder: parsed.folder,
          uidValidity: parsed.uidValidity,
          uid: ran.value.uid,
          source: ran.value.source,
        }),
      );
    },
    replyHeaders({ parentProviderMessageId, parentReferences }) {
      return Promise.resolve(
        imapReplyHeaders({ parentMessageId: parentProviderMessageId, parentReferences }),
      );
    },
    async send({ message, signal }) {
      if (config.smtp === null) return unavailable("send");
      const built = buildImapOutbound(message);
      const envelopeTo = [...message.to, ...message.cc, ...message.bcc];
      const sent = await deps.sendSmtp(
        {
          host: config.smtp.host,
          port: config.smtp.port,
          secure: config.smtp.secure ?? config.credentials.secure,
          allowSelfSigned: config.credentials.allowSelfSigned,
          username: config.credentials.username,
          password: config.credentials.password,
        },
        { from: message.from, to: envelopeTo },
        built.raw,
        signal,
      );
      signal.throwIfAborted();
      if (!sent.ok) return ok(smtpFailure(sent.error));
      const sentFolder = config.folders.sent;
      if (sentFolder !== null && capabilities.savesSentCopy) {
        const appended = await withSession(config, deps, signal, (session) =>
          session.append(sentFolder, built.raw, signal),
        );
        if (!appended.ok) {
          console.error("[imap send] sent copy failed", { code: appended.error.id });
        }
      }
      return ok({
        kind: "sent",
        providerMessageId: built.messageId,
        providerThreadId: built.threadId,
        ...(sent.value.rejectedRecipients.length > 0
          ? { rejectedRecipients: sent.value.rejectedRecipients }
          : {}),
      });
    },
    async sentCopy({ providerMessageId, signal }) {
      const sentFolder = config.folders.sent;
      if (sentFolder === null) {
        return err(new AppError(ERROR_IDS.IMAP_SENT_COPY_FAILED, "mailbox has no Sent folder", {}));
      }
      const fallback = ok({ threadId: providerMessageId, snippet: null });
      const ran = await withSession(config, deps, signal, (session) =>
        session.searchByMessageId(sentFolder, `<${providerMessageId}>`, signal),
      );
      if (!ran.ok) return fallback;
      const uid = ran.value[0];
      if (uid === undefined) return fallback;
      const fetched = await withSession(config, deps, signal, (session) =>
        session.fetchOne(sentFolder, uid, signal),
      );
      if (!fetched.ok || fetched.value === null) return fallback;
      const parsed = await parseImapSource({
        folder: sentFolder,
        uidValidity: "0",
        uid: fetched.value.uid,
        source: fetched.value.source,
        direction: "outbound",
      });
      return ok({
        threadId: parsed.threadId === "" ? providerMessageId : parsed.threadId,
        snippet: parsed.snippet,
      });
    },
    async getAttachment({ messageId, attachmentId, providerFolder, providerUid, signal }) {
      if (providerFolder === null || providerUid === null) {
        return err(
          new AppError(
            ERROR_IDS.IMAP_ATTACHMENT_UNAVAILABLE,
            "attachment has no imap location",
            {},
          ),
        );
      }
      const index = Number(attachmentId);
      if (!Number.isInteger(index) || index < 1) {
        return err(
          new AppError(ERROR_IDS.IMAP_ATTACHMENT_UNAVAILABLE, "unknown attachment reference", {}),
        );
      }
      const ran = await withSession(config, deps, signal, (session) =>
        session.fetchOne(providerFolder, providerUid, signal),
      );
      if (!ran.ok) return ran;
      if (ran.value === null) {
        return err(
          new AppError(ERROR_IDS.IMAP_ATTACHMENT_UNAVAILABLE, "message is gone", {
            providerUid,
          }),
        );
      }
      const parsed = await PostalMime.parse(ran.value.source);
      const parsedMessageId = bareMessageId(parsed.messageId);
      const matches =
        parsedMessageId !== ""
          ? parsedMessageId === messageId
          : await fallbackIdentityMatches(
              config,
              deps,
              providerFolder,
              providerUid,
              messageId,
              signal,
            );
      if (!matches) {
        return err(
          new AppError(
            ERROR_IDS.IMAP_ATTACHMENT_UNAVAILABLE,
            "attachment no longer belongs to this message",
            { providerUid },
          ),
        );
      }
      const part = parsed.attachments[index - 1];
      if (part === undefined) {
        return err(
          new AppError(ERROR_IDS.IMAP_ATTACHMENT_UNAVAILABLE, "attachment part is missing", {
            providerUid,
            attachmentId,
          }),
        );
      }
      return ok({ dataBase64: toBase64Url(attachmentBytes(part.content)) });
    },
  };
}

export { bareMessageId };
