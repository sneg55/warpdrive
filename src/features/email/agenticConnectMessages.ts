import { ERROR_IDS } from "@/constants/errorIds";
import { deniedContent } from "@/features/permissions/deniedMessage";
import { asClientError, type ReportedError } from "@/types/reportedError";

const SESSION_INVALID = "Your session is no longer valid. Reload the page and sign in again.";

const MESSAGES: Record<string, string> = {
  [ERROR_IDS.AINBOX_AUTH_FAILED]: "The agentic inbox rejected the client id or secret.",
  [ERROR_IDS.AINBOX_NOT_FORK]: "That server is not the Warpdrive fork of agentic inbox.",
  [ERROR_IDS.AINBOX_MAILBOX_NOT_FOUND]: "The agentic inbox has no mailbox with that address.",
  [ERROR_IDS.AINBOX_SCHEMA_FAILED]: "The agentic inbox sent a response Warpdrive could not read.",
  [ERROR_IDS.AINBOX_TRANSPORT_FAILED]: "Could not reach the agentic inbox. Check the base URL.",
  [ERROR_IDS.GMAIL_TEAM_MAILBOX_PERSONAL_COLLISION]:
    "That address is already connected as another mailbox.",
  [ERROR_IDS.GMAIL_TEAM_MAILBOX_INPUT_INVALID]:
    "Check the fields: the base URL must be https and the address a valid email.",
  [ERROR_IDS.AINBOX_DISABLED]: "Connecting an agentic inbox is not enabled.",
  [ERROR_IDS.AUTH_CSRF]: SESSION_INVALID,
  [ERROR_IDS.AUTH_SESSION_DEAD]: SESSION_INVALID,
  [ERROR_IDS.PERM_TEAM_MAILBOX_ADMIN_REQUIRED]: "Only administrators can manage team mailboxes.",
};

export function agenticConnectMessage(error: ReportedError): string {
  const { id, denial } = asClientError(error) ?? { id: "" };
  if (id === ERROR_IDS.PERM_DENIED) return deniedContent(denial).body;
  return MESSAGES[id] ?? `Connecting failed (${id}).`;
}

const MAILBOX_MESSAGES: Record<string, string> = {
  [ERROR_IDS.AINBOX_AUTH_FAILED]:
    "This mailbox's access token was rejected by the agentic inbox. Reconnect it with new credentials.",
};

export function agenticMailboxErrorMessage(errorId: string): string {
  return (
    MAILBOX_MESSAGES[errorId] ?? MESSAGES[errorId] ?? `This mailbox reported an error (${errorId}).`
  );
}
