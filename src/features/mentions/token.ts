const UUID_PATTERN = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
const NAME_MAX_CHARS = 80;
const TOKEN_RE = new RegExp(`@\\[([^\\]]{1,${NAME_MAX_CHARS}})\\]\\((${UUID_PATTERN})\\)`, "g");
const UNNAMED_USER = "user";

export type MentionPart =
  | { kind: "text"; value: string }
  | { kind: "mention"; name: string; userId: string };

export function mentionDisplayName(name: string): string {
  const cleaned = name
    .replace(/[[\]]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NAME_MAX_CHARS)
    .trim();
  return cleaned === "" ? UNNAMED_USER : cleaned;
}

export function formatMentionToken(name: string, userId: string): string {
  return `@[${mentionDisplayName(name)}](${userId})`;
}

export function splitMentions(body: string): MentionPart[] {
  const parts: MentionPart[] = [];
  let last = 0;
  for (const match of body.matchAll(TOKEN_RE)) {
    const [whole, name = "", userId = ""] = match;
    if (match.index > last) parts.push({ kind: "text", value: body.slice(last, match.index) });
    parts.push({ kind: "mention", name, userId: userId.toLowerCase() });
    last = match.index + whole.length;
  }
  if (last < body.length) parts.push({ kind: "text", value: body.slice(last) });
  return parts;
}

export function mentionsAsPlainText(body: string): string {
  return body.replace(TOKEN_RE, "@$1");
}
