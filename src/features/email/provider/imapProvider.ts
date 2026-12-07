import { EMAIL_PROVIDER_KIND } from "@/constants/email";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { err, ok, type Result } from "@/types/result";
import { syncImapMailbox } from "../imapSync";
import type { ParsedMessage } from "../mimeParse";
import type { ReplyThreadHeaders } from "../replyHeaders";
import { capabilitiesFor } from "./capabilities";
import type { ImapCredentials } from "./imapCredentials";
import type { MailProvider, MailProviderCapabilities } from "./types";

export interface ImapProviderConfig {
  host: string;
  credentials: ImapCredentials;
  storedCapabilities: MailProviderCapabilities | null;
}

function unavailable(what: string): Result<never, AppError> {
  return err(
    new AppError(ERROR_IDS.IMAP_OPERATION_UNAVAILABLE, `${what} is not available for imap`, {}),
  );
}

export function imapProvider(config: ImapProviderConfig): MailProvider {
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
    backfill() {
      return Promise.resolve(
        err(
          new AppError(
            ERROR_IDS.EMAIL_PROVIDER_BACKFILL_UNAVAILABLE,
            "imap history import is not configured",
            {},
          ),
        ),
      );
    },
    trashThread() {
      return Promise.resolve(unavailable("trash"));
    },
    findSentByMessageIdHeader() {
      return Promise.resolve(ok(null));
    },
    fetchParsed(): Promise<Result<ParsedMessage | null, AppError>> {
      return Promise.resolve(unavailable("message fetch"));
    },
    replyHeaders(): Promise<ReplyThreadHeaders> {
      return Promise.resolve({});
    },
    send() {
      return Promise.resolve(unavailable("send"));
    },
    sentCopy() {
      return Promise.resolve(unavailable("sent copy"));
    },
    getAttachment() {
      return Promise.resolve(unavailable("attachment fetch"));
    },
  };
}
