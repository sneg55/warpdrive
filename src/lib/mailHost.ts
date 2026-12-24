import { IMAP_MAX_HOST_LENGTH } from "@/constants/email";

const WILDCARD_PREFIX = "*.";
const NOT_A_BARE_HOST = /[/*\s]/;

export function normalizeMailHost(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.length === 0 || trimmed.length > IMAP_MAX_HOST_LENGTH) return null;
  const candidate = trimmed.includes(":") ? `[${trimmed}]` : trimmed;
  const url = URL.parse(`imaps://${candidate}`);
  if (url === null) return null;
  let host = url.hostname;
  if (host.startsWith("[") && host.endsWith("]")) host = host.slice(1, -1);
  if (host === "" || host.includes("]")) return null;
  return host;
}

export function normalizeAllowedMailHost(raw: string): string | null {
  const entry = raw.trim();
  const prefix = entry.startsWith(WILDCARD_PREFIX) ? WILDCARD_PREFIX : "";
  const bare = entry.slice(prefix.length);
  if (NOT_A_BARE_HOST.test(bare)) return null;
  const host = normalizeMailHost(bare);
  return host === null ? null : `${prefix}${host}`;
}

export function isMailHostAllowed(host: string, allowed: readonly string[]): boolean {
  if (allowed.length === 0) return true;
  return allowed.some((entry) =>
    entry.startsWith(WILDCARD_PREFIX) ? host.endsWith(entry.slice(1)) : host === entry,
  );
}
