import { AGENTIC_MAX_RECIPIENTS, EMAIL_PROVIDER_KIND } from "@/constants/email";
import type { MailProviderCapabilities, ProviderKind } from "./types";

export const PROVIDER_CAPABILITIES: Record<ProviderKind, MailProviderCapabilities> = {
  [EMAIL_PROVIDER_KIND.gmail]: {
    canTrash: true,
    maxRecipients: null,
    savesSentCopy: true,
    idempotentSend: false,
  },
  [EMAIL_PROVIDER_KIND.agenticInbox]: {
    canTrash: false,
    maxRecipients: AGENTIC_MAX_RECIPIENTS,
    savesSentCopy: true,
    idempotentSend: true,
  },
  [EMAIL_PROVIDER_KIND.imap]: {
    canTrash: false,
    maxRecipients: null,
    savesSentCopy: false,
    idempotentSend: false,
  },
};

export function capabilitiesFor(
  kind: ProviderKind,
  stored: MailProviderCapabilities | null,
): MailProviderCapabilities {
  return stored ?? PROVIDER_CAPABILITIES[kind];
}
