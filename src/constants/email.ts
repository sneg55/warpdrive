export const EMAIL_ACCOUNT_STATUS = ["connected", "disconnected", "error"] as const;
export const EMAIL_MESSAGE_DIRECTION = ["inbound", "outbound"] as const;
export const GMAIL_DRAFT_LABEL = "DRAFT";
export const EMAIL_SEND_STATUS = [
  "pending",
  "sending",
  "sent",
  "failed",
  "needs_review",
  "waiting_for_limit",
] as const;
export const EMAIL_PROVIDER_KIND = {
  gmail: "gmail",
  agenticInbox: "agentic_inbox",
  imap: "imap",
} as const;
export const EMAIL_PROVIDER = [
  EMAIL_PROVIDER_KIND.gmail,
  EMAIL_PROVIDER_KIND.agenticInbox,
  EMAIL_PROVIDER_KIND.imap,
] as const;
export const IMAP_FOLDER_ROLE = ["inbox", "sent", "trash"] as const;
export const IMAP_INBOX_FOLDER = "INBOX";
export const IMAP_SENT_FOLDER_NAMES = ["sent", "sent items", "sent messages"] as const;
export const IMAP_TRASH_FOLDER_NAMES = ["trash", "deleted", "bin"] as const;
export const IMAP_DEFAULT_IMAPS_PORT = 993;
export const IMAP_DEFAULT_STARTTLS_PORT = 143;
export const IMAP_MAX_HOST_LENGTH = 253;
export const IMAP_MAX_USERNAME_LENGTH = 254;
export const IMAP_MAX_PASSWORD_LENGTH = 1000;
export const IMAP_CONNECT_TIMEOUT_MS = 10_000;
export const IMAP_SOCKET_TIMEOUT_MS = 30_000;
export const IMAP_ACTION_TIMEOUT_MS = 30_000;
export const IMAP_BACKFILL_PAGE_SIZE = 50;
export const IMAP_BACKFILL_UID_SPAN = 200;
export const IMAP_SYNC_BATCH_SIZE = 50;
export const IMAP_SYNC_MAX_BATCHES = 4;
export const IMAP_DEFAULT_SMTPS_PORT = 465;
export const IMAP_DEFAULT_SUBMISSION_PORT = 587;
export const IMAP_SEND_TIMEOUT_MS = 30_000;
export const IMAP_SMTP_MAX_MESSAGE_BYTES = 25 * 1024 * 1024;
export const EMAIL_SNIPPET_MAX_CHARS = 200;
export const AGENTIC_CHANGES_PAGE_LIMIT = 100;
export const AGENTIC_FOLDER = {
  sent: "sent",
  draft: "draft",
  spam: "spam",
  trash: "trash",
} as const;
export const AGENTIC_UNIMPORTED_FOLDERS: readonly string[] = [
  AGENTIC_FOLDER.draft,
  AGENTIC_FOLDER.spam,
  AGENTIC_FOLDER.trash,
];
export const EMAIL_VISIBILITY = ["private", "shared"] as const;
export const EMAIL_TRACKING_EVENT_TYPE = ["open", "click"] as const;
export const MAIL_FOLLOW_UP_STATUS = ["none", "waiting", "replied", "closed"] as const;
export const MAIL_LABELS = ["important", "to_do", "later"] as const;

export const SYNC_CADENCE_SECONDS = 90;
export const RATE_LIMITED_SYNC_DELAY_SECONDS = 900;
export const SYNC_PAUSE_AFTER_HOURS = 72;
export const SYNC_STALL_SECONDS = 15 * 60;
export const RESYNC_WINDOW_MARGIN_SECONDS = 600;
export const SYNC_JITTER_MODULO_SECONDS = 90;
export const TOKEN_REFRESH_SKEW_SECONDS = 60;
export const CLAIM_LEASE_SECONDS = 120;
export const RECONCILE_WINDOW_MS = 600_000;
export const AGENTIC_RETRY_LATER_DEFAULT_MS = 300_000;
export const AGENTIC_MAX_RECIPIENTS = 50;
export const BACKOFF_START_MS = 2_000;
export const INBOX_SEARCH_DEBOUNCE_MS = 250;
export const RECIPIENT_SEARCH_LIMIT = 10;
export const RECIPIENT_SEARCH_SCAN = 200;
export const RECIPIENT_SEARCH_DEBOUNCE_MS = 200;
export const RECIPIENT_SEARCH_MAX_QUERY = 100;
export const RECIPIENT_SEARCH_MAX_EXCLUDE = 200;
export const AGENTIC_ACTION_TIMEOUT_MS = 30_000;
export const AGENTIC_ENQUEUE_TIMEOUT_MS = 10_000;
