export const X_API_BASE = "https://api.x.com";
export const X_AUTHORIZE_URL = "https://x.com/i/oauth2/authorize";
export const X_TOKEN_URL = "https://api.x.com/2/oauth2/token";
export const X_REVOKE_URL = "https://api.x.com/2/oauth2/revoke";
export const X_OAUTH_SCOPES = "dm.read dm.write tweet.read users.read offline.access";
export const X_FIRST_PAGE_SIZE = 5;
export const X_EVENTS_PAGE_SIZE = 100;
export const X_CONVERSATIONS_PAGE_SIZE = 100;
export const X_FIRST_RUN_DAYS = 30;
export const X_SYNC_CRON = "*/2 * * * *";
export const X_SNOWFLAKE_EPOCH_MS = 1288834974657;
export const X_OAUTH_INTENT_PREFIX = "x.";
export const X_OAUTH_INTENT_MAX_AGE = 600;
export const X_OAUTH_STATE_COOKIE = "x_oauth_state";
export const X_SYNC_RUN_TIMEOUT_MS = 4 * 60 * 1000;
export const X_SYNC_ACCOUNT_TIMEOUT_MS = 60_000;
export const X_ACCOUNT_STATUS = ["connected", "reconnect_required"] as const;
export const X_MESSAGE_DIRECTION = ["inbound", "outbound"] as const;
export const X_SNIPPET_LENGTH = 140;
export const X_LIST_PAGE_SIZE = 50;
export const X_READ_TIMEOUT_MS = 15_000;
export const X_DM_TEXT_MAX = 10000;
export const X_BACKFILL_RUN_TIMEOUT_MS = 4 * 60 * 1000;
export const X_UNLOCK_TIMEOUT_MS = 30_000;
export const X_BACKFILL_MAX_CONVERSATIONS_PER_RUN = 15;
export const X_BACKFILL_RESUME_DELAY_SECONDS = 900;
export const X_PROFILE_URL_PATTERN =
  /^(?:https?:\/\/)?(?:(?:www|mobile)\.)?(?:x|twitter)\.com\/@?([A-Za-z0-9_]{1,15})(?=$|[/?#])/i;
export const X_RESERVED_PATHS: ReadonlySet<string> = new Set([
  "compose",
  "explore",
  "hashtag",
  "home",
  "i",
  "intent",
  "login",
  "messages",
  "notifications",
  "privacy",
  "search",
  "settings",
  "share",
  "signup",
  "tos",
]);
export const X_DEAL_CONVERSATION_LIMIT = 20;
export const X_HISTORY_ID_PREFIX = "x-";
