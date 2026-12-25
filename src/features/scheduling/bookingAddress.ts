import { BOOKING_PAGE_PREFIX, SHARE_CODE_ALPHABET, SHARE_CODE_CHARS } from "@/constants/scheduling";

const HOST_WITHOUT_LATIN_LETTERS = "meet";
const MEETING_WORDS_MAX_CHARS = 50;
const ACCENTS_AND_APOSTROPHES = /[\p{M}'’]/gu;
const PUBLIC_TOKEN = new RegExp(
  `^(?:[A-Za-z0-9_-]{43}|[${SHARE_CODE_ALPHABET}]{${SHARE_CODE_CHARS}})$`,
);

export interface BookingAddress {
  hostName: string;
  meetingName: string;
  code: string;
}

function urlWords(text: string): string {
  return text
    .normalize("NFKD")
    .replace(ACCENTS_AND_APOSTROPHES, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function shortened(words: string): string {
  if (words.length <= MEETING_WORDS_MAX_CHARS) return words;
  const lastBreak = words.lastIndexOf("-", MEETING_WORDS_MAX_CHARS);
  return words.slice(0, lastBreak > 0 ? lastBreak : MEETING_WORDS_MAX_CHARS);
}

export function bookingPath({ hostName, meetingName, code }: BookingAddress): string {
  const [firstName = ""] = hostName.trim().split(/[\s@]/);
  const host = urlWords(firstName) || HOST_WITHOUT_LATIN_LETTERS;
  const meeting = shortened(urlWords(meetingName));
  return `${BOOKING_PAGE_PREFIX}${host}/${meeting === "" ? code : `${meeting}-${code}`}`;
}

export function bookingTokenOf(path: readonly string[]): string {
  const [first = "", second, ...deeper] = path;
  if (second === undefined) return first;
  return deeper.length > 0 ? "" : second.slice(second.lastIndexOf("-") + 1);
}

export function isPublicToken(token: string): boolean {
  return PUBLIC_TOKEN.test(token);
}
