import { mentionDisplayName, splitMentions } from "./token";

interface MentionRange {
  start: number;
  end: number;
  userId: string;
}

export interface MentionDraft {
  text: string;
  mentions: MentionRange[];
}

export interface MentionQuery {
  start: number;
  end: number;
  query: string;
}

export interface MentionUser {
  id: string;
  name: string;
  avatarUrl?: string | null;
}

const MAX_SUGGESTIONS = 8;
const QUERY_BEFORE_CARET_RE = /(?:^|[\s([{])@((?:[^\s@]+(?: [^\s@]*){0,3})?)$/;

export function draftFromBody(body: string): MentionDraft {
  let text = "";
  const mentions: MentionRange[] = [];
  for (const part of splitMentions(body)) {
    if (part.kind === "text") {
      text += part.value;
      continue;
    }
    const start = text.length;
    text += `@${part.name}`;
    mentions.push({ start, end: text.length, userId: part.userId });
  }
  return { text, mentions };
}

export function bodyFromDraft({ text, mentions }: MentionDraft): string {
  let body = "";
  let last = 0;
  for (const m of mentions) {
    body += `${text.slice(last, m.start)}@[${text.slice(m.start + 1, m.end)}](${m.userId})`;
    last = m.end;
  }
  return body + text.slice(last);
}

function commonPrefixLength(a: string, b: string, max: number): number {
  let n = 0;
  while (n < max && a[n] === b[n]) n += 1;
  return n;
}

function unchangedTailLength(before: string, after: string, caret: number): number {
  const tail = after.length - caret;
  if (tail <= before.length && before.endsWith(after.slice(caret))) return tail;
  let n = 0;
  const max = Math.min(before.length, after.length);
  while (n < max && before[before.length - 1 - n] === after[after.length - 1 - n]) n += 1;
  return n;
}

export function editDraft(draft: MentionDraft, text: string, caret: number): MentionDraft {
  const tail = unchangedTailLength(draft.text, text, caret);
  const replacedEnd = draft.text.length - tail;
  const replacedStart = commonPrefixLength(
    draft.text,
    text,
    Math.min(replacedEnd, text.length - tail),
  );
  const shift = text.length - draft.text.length;
  const mentions = draft.mentions.flatMap((m) => {
    if (m.end <= replacedStart) return [m];
    if (m.start >= replacedEnd) return [{ ...m, start: m.start + shift, end: m.end + shift }];
    return [];
  });
  return { text, mentions };
}

export function insertMention(
  draft: MentionDraft,
  at: { start: number; end: number },
  user: MentionUser,
): { draft: MentionDraft; caret: number } {
  const label = `@${mentionDisplayName(user.name)}`;
  const rest = draft.text.slice(at.end);
  const spacer = /^\s/.test(rest) ? "" : " ";
  const text = `${draft.text.slice(0, at.start)}${label}${spacer}${rest}`;
  const end = at.start + label.length;
  const next = editDraft(draft, text, end + spacer.length);
  const mentions = [...next.mentions, { start: at.start, end, userId: user.id }].sort(
    (a, b) => a.start - b.start,
  );
  return { draft: { text, mentions }, caret: end + 1 };
}

export function activeMentionQuery(draft: MentionDraft, caret: number): MentionQuery | null {
  const query = QUERY_BEFORE_CARET_RE.exec(draft.text.slice(0, caret))?.[1];
  if (query === undefined) return null;
  const start = caret - query.length - 1;
  if (draft.mentions.some((m) => m.start === start)) return null;
  return { start, end: caret, query };
}

export function matchMentionUsers<T extends MentionUser>(users: readonly T[], query: string): T[] {
  const needle = query.toLowerCase();
  const startsWord = (u: T): boolean => ` ${u.name.toLowerCase()}`.includes(` ${needle}`);
  return users
    .filter((u) => u.name.toLowerCase().includes(needle))
    .sort((a, b) => Number(startsWord(b)) - Number(startsWord(a)) || a.name.localeCompare(b.name))
    .slice(0, MAX_SUGGESTIONS);
}
