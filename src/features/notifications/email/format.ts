import { NOTIFICATION_EMAIL } from "@/constants/notificationEmailStrings";

const FALLBACK_TIME_ZONE = "UTC";
const EXCERPT_MAX_CHARS = 280;
const ELLIPSIS = "…";
const MENTION_TOKEN_RE = /@\[([^\]]{1,80})\]\([0-9a-fA-F-]{36}\)/g;

function resolveTimeZone(timeZone: string | null): string {
  if (timeZone === null || timeZone.trim() === "") return FALLBACK_TIME_ZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return timeZone;
  } catch {
    return FALLBACK_TIME_ZONE;
  }
}

const MS_PER_DAY = 86_400_000;

const DATE_PARTS = {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
} as const;

function nearestUtcMidnight(creatorLocalMidnight: Date): Date {
  return new Date(Math.round(creatorLocalMidnight.getTime() / MS_PER_DAY) * MS_PER_DAY);
}

export function formatDue(dueAt: Date, allDay: boolean, timeZone: string | null): string {
  if (allDay) {
    const day = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...DATE_PARTS }).format(
      nearestUtcMidnight(dueAt),
    );
    return `${day} (${NOTIFICATION_EMAIL.allDay})`;
  }
  const zone = resolveTimeZone(timeZone);
  const formatted = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    ...DATE_PARTS,
    hour: "numeric",
    minute: "2-digit",
  }).format(dueAt);
  return `${formatted} (${zone})`;
}

export function oneLine(value: string, maxChars: number): string {
  const collapsed = value.replace(/\s+/g, " ").trim();
  if (collapsed.length <= maxChars) return collapsed;
  return `${collapsed.slice(0, maxChars - 1).trimEnd()}${ELLIPSIS}`;
}

export function excerptOf(body: string): string {
  return oneLine(body.replace(MENTION_TOKEN_RE, "@$1"), EXCERPT_MAX_CHARS);
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => {
    const map: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return map[c] ?? c;
  });
}
