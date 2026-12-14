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
  E_PERM_001: "IMAP mailboxes are not enabled.",
  E_PERM_006: "Only administrators can manage team mailboxes.",
};

export function imapConnectMessage(errorId: string): string {
  return MESSAGES[errorId] ?? `Connecting failed (${errorId}).`;
}
