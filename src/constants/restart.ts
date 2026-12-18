export const HEALTH_PATH = "/api/health";
export const HEALTH_PROBE_TIMEOUT_MS = 5_000;
export const RESTART_CONFIRM_DELAYS_MS = [0, 3_000, 8_000] as const;
export const RESTART_POLL_MS = 5_000;
export const RESTART_POLL_JITTER_MS = 2_000;
export const PROXY_OUTAGE_STATUSES: readonly number[] = [502, 503, 504];
