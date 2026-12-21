import { splitMentions } from "./token";

export function parseMentions(body: string): { userId: string; display: string }[] {
  const seen = new Set<string>();
  const out: { userId: string; display: string }[] = [];
  for (const part of splitMentions(body)) {
    if (part.kind !== "mention" || seen.has(part.userId)) continue;
    seen.add(part.userId);
    out.push({ userId: part.userId, display: part.name });
  }
  return out;
}
