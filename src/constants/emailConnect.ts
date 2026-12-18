export const EMAIL_CONNECT_PARAM = "connect";

export const EMAIL_CONNECT_STATUS = {
  ok: "ok",
  error: "error",
  syncNotQueued: "sync_not_queued",
  accountMismatch: "account_mismatch",
} as const;

export type EmailConnectStatus = (typeof EMAIL_CONNECT_STATUS)[keyof typeof EMAIL_CONNECT_STATUS];
