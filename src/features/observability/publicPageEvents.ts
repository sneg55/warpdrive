import { SHARE_CODE_ALPHABET, SHARE_CODE_CHARS } from "@/constants/scheduling";
import { isTelemetryFreePath } from "./telemetryConfig";

const LONG_TOKEN = "[A-Za-z0-9_-]{43}";
const CODE_WITH_WORDS = `(?:[a-z0-9-]+/)?(?:[a-z0-9-]+-)?[${SHARE_CODE_ALPHABET}]{${SHARE_CODE_CHARS}}(?![A-Za-z0-9])`;
const TOKEN_PATH = new RegExp(`/book(?:ing(?:/manage)?)?/(?:${LONG_TOKEN}|${CODE_WITH_WORDS})`);
const SNAPSHOT_DATA = "$snapshot_data";

type CapturedEvent = { properties?: Record<string, unknown> } | null;

function recordedPages(snapshots: unknown): unknown[] {
  if (!Array.isArray(snapshots)) return [];
  return snapshots.map((snapshot: { data?: { href?: unknown } } | null) => snapshot?.data?.href);
}

export function recordsPublicPage(event: CapturedEvent, pathname: string): boolean {
  if (isTelemetryFreePath(pathname)) return true;
  const { [SNAPSHOT_DATA]: snapshots, ...properties } = event?.properties ?? {};
  return TOKEN_PATH.test(JSON.stringify([properties, recordedPages(snapshots)]));
}
