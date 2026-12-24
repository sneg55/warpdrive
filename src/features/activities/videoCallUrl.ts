import { z } from "zod";

const WEB_PROTOCOL = /^https?$/;
const LEADING_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
const TRAILING_SLASHES = /\/+$/;
const MAX_VIDEO_CALL_URL_LENGTH = 2048;

export const videoCallUrlSchema = z.url({ protocol: WEB_PROTOCOL }).max(MAX_VIDEO_CALL_URL_LENGTH);

function looksLikeWebAddress(url: string): boolean {
  const { hostname, username } = new URL(url);
  return hostname.includes(".") && username === "";
}

export function normalizeVideoCallUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const hasScheme = LEADING_SCHEME.test(trimmed);
  const parsed = videoCallUrlSchema.safeParse(hasScheme ? trimmed : `https://${trimmed}`);
  if (!parsed.success) return null;
  return hasScheme || looksLikeWebAddress(parsed.data) ? parsed.data : null;
}

export function newVideoCallLink(base: string): string {
  return `${base.replace(TRAILING_SLASHES, "")}/${crypto.randomUUID()}`;
}
