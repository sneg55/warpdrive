import { ERROR_IDS } from "@/constants/errorIds";
import { deniedContent } from "@/features/permissions/deniedMessage";
import { asClientError, type ReportedError } from "@/types/reportedError";

const SESSION_INVALID = "Your session is no longer valid. Reload the page and sign in again.";

const MESSAGES: Record<string, string> = {
  E_AINBOX_001: "The agentic inbox rejected the client id or secret.",
  E_AINBOX_002: "That server is not the Warpdrive fork of agentic inbox.",
  E_AINBOX_003: "The agentic inbox has no mailbox with that address.",
  E_AINBOX_008: "The agentic inbox sent a response Warpdrive could not read.",
  E_AINBOX_009: "Could not reach the agentic inbox. Check the base URL.",
  E_GMAIL_027: "That address is already connected as another mailbox.",
  E_GMAIL_028: "Check the fields: the base URL must be https and the address a valid email.",
  [ERROR_IDS.AINBOX_DISABLED]: "Connecting an agentic inbox is not enabled.",
  [ERROR_IDS.AUTH_CSRF]: SESSION_INVALID,
  [ERROR_IDS.AUTH_SESSION_DEAD]: SESSION_INVALID,
  E_PERM_006: "Only administrators can manage team mailboxes.",
};

export function agenticConnectMessage(error: ReportedError): string {
  const { id, denial } = asClientError(error) ?? { id: "" };
  if (id === ERROR_IDS.PERM_DENIED) return deniedContent(denial).body;
  return MESSAGES[id] ?? `Connecting failed (${id}).`;
}

const MAILBOX_MESSAGES: Record<string, string> = {
  E_AINBOX_001:
    "This mailbox's access token was rejected by the agentic inbox. Reconnect it with new credentials.",
};

export function agenticMailboxErrorMessage(errorId: string): string {
  return (
    MAILBOX_MESSAGES[errorId] ?? MESSAGES[errorId] ?? `This mailbox reported an error (${errorId}).`
  );
}
