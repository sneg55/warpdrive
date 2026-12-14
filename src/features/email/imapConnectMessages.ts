import { ERROR_IDS } from "@/constants/errorIds";
import { deniedContent } from "@/features/permissions/deniedMessage";
import { asClientError, type ReportedError } from "@/types/reportedError";

const SESSION_INVALID = "Your session is no longer valid. Reload the page and sign in again.";

const MESSAGES: Record<string, string> = {
  E_IMAP_001: "The mail server rejected the username or password.",
  E_IMAP_002: "Could not reach the mail server. Check the host, port and TLS settings.",
  E_IMAP_003: "That mailbox has no INBOX folder.",
  E_IMAP_009: "Stored IMAP credentials are unreadable. Reconnect the mailbox.",
  E_IMAP_013:
    "The server certificate is not trusted. If this server uses a private certificate, enable the self-signed option.",
  E_IMAP_017:
    "The mail server does not offer STARTTLS. Use implicit TLS or enable STARTTLS on the server.",
  E_GMAIL_027: "That address is already connected as another mailbox.",
  E_EMAIL_004: "You already have a personal mailbox.",
  E_GMAIL_028: "Check the fields: the host must be a name or IP and the address a valid email.",
  [ERROR_IDS.IMAP_DISABLED]: "IMAP mailboxes are not enabled.",
  [ERROR_IDS.AUTH_CSRF]: SESSION_INVALID,
  [ERROR_IDS.AUTH_SESSION_DEAD]: SESSION_INVALID,
  E_PERM_006: "Only administrators can manage team mailboxes.",
};

export function imapConnectMessage(error: ReportedError): string {
  const { id, denial } = asClientError(error) ?? { id: "" };
  if (id === ERROR_IDS.PERM_DENIED) return deniedContent(denial).body;
  return MESSAGES[id] ?? `Connecting failed (${id}).`;
}
