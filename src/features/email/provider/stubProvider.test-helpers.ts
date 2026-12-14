import { EMAIL_PROVIDER_KIND } from "@/constants/email";
import type { AppError } from "@/constants/errorIds";
import { ok, type Result } from "@/types/result";
import type { MailProvider, ProviderKind, ProviderSendOutcome } from "./types";

export const STUB_CAPABILITIES = {
  canTrash: false,
  maxRecipients: null,
  savesSentCopy: true,
  idempotentSend: true,
};

const res = <T>(value: T): Promise<T> => Promise.resolve(value);

export function stubMailProvider(
  kind: ProviderKind = EMAIL_PROVIDER_KIND.agenticInbox,
  overrides: Partial<MailProvider> = {},
): MailProvider {
  return {
    kind,
    capabilities: STUB_CAPABILITIES,
    sync: () => res(ok({ applied: 0 })),
    backfill: () => res(ok({ done: true })),
    trashThread: () => res(ok(undefined)),
    findSentByMessageIdHeader: () => res(ok(null)),
    fetchParsed: () => res(ok(null)),
    replyHeaders: () => res({}),
    send: (): Promise<Result<ProviderSendOutcome, AppError>> =>
      res(ok({ kind: "sent", providerMessageId: "m-1", providerThreadId: "t-1" })),
    sentCopy: () => res(ok({ threadId: "t-1", snippet: null })),
    getAttachment: () => res(ok({ dataBase64: "" })),
    ...overrides,
  };
}
