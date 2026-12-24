import { ERROR_IDS } from "@/constants/errorIds";
import { deniedContent } from "@/features/permissions/deniedMessage";
import { asClientError, type ReportedError } from "@/types/reportedError";

const SESSION_INVALID = "Your session is no longer valid. Reload the page and sign in again.";

const MESSAGES: Record<string, string> = {
  [ERROR_IDS.IMAP_LOGIN_FAILED]: "The mail server rejected the username or password.",
  [ERROR_IDS.IMAP_CONNECTION_FAILED]:
    "Could not reach the mail server. Check the host, port and TLS settings.",
  [ERROR_IDS.IMAP_INBOX_UNAVAILABLE]: "That mailbox has no INBOX folder.",
  [ERROR_IDS.IMAP_CREDENTIALS_INVALID]:
    "Stored IMAP credentials are unreadable. Reconnect the mailbox.",
  [ERROR_IDS.IMAP_CERTIFICATE_REJECTED]:
    "The server certificate is not trusted. If this server uses a private certificate, enable the self-signed option.",
  [ERROR_IDS.IMAP_STARTTLS_UNAVAILABLE]:
    "The mail server does not offer STARTTLS. Use implicit TLS or enable STARTTLS on the server.",
  [ERROR_IDS.GMAIL_TEAM_MAILBOX_PERSONAL_COLLISION]:
    "That address is already connected as another mailbox.",
  [ERROR_IDS.EMAIL_PERSONAL_MAILBOX_EXISTS]: "You already have a personal mailbox.",
  [ERROR_IDS.GMAIL_TEAM_MAILBOX_INPUT_INVALID]:
    "Check the fields: the host must be a name or IP and the address a valid email.",
  [ERROR_IDS.IMAP_HOST_NOT_ALLOWED]:
    "This workspace does not allow that mail server. Ask an admin which IMAP and SMTP hosts can be used.",
  [ERROR_IDS.IMAP_DISABLED]: "IMAP mailboxes are not enabled.",
  [ERROR_IDS.AUTH_CSRF]: SESSION_INVALID,
  [ERROR_IDS.AUTH_SESSION_DEAD]: SESSION_INVALID,
  [ERROR_IDS.PERM_TEAM_MAILBOX_ADMIN_REQUIRED]: "Only administrators can manage team mailboxes.",
};

export function imapConnectMessage(error: ReportedError | undefined): string {
  const { id, denial } = asClientError(error) ?? { id: "" };
  if (id === ERROR_IDS.PERM_DENIED) return deniedContent(denial).body;
  return MESSAGES[id] ?? `Connecting failed (${id}).`;
}
