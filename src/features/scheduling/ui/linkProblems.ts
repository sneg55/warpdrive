import { type IsoWeekday, SCHEDULING_LIMITS as LIMITS } from "@/constants/scheduling";
import { type LinkInput, linkInput, windowsProblem } from "../schemas";
import {
  type LinkDraft,
  toLinkInput,
  WEEKDAYS,
  type WindowDraft,
  windowMinutes,
} from "./linkDraft";
import { SCHEDULER_STRINGS } from "./strings";

const P = SCHEDULER_STRINGS.problems;

type InputOf<K extends LinkInput["kind"]> = Extract<LinkInput, { kind: K }>;
export type ProblemField = Exclude<
  keyof InputOf<"general"> | keyof InputOf<"specific">,
  "kind" | "inviteeFields" | "requiresEmailCode"
>;

export interface LinkProblems {
  fields: Partial<Record<ProblemField, string>>;
  days: Partial<Record<IsoWeekday, string>>;
  questions: Record<string, string>;
}

const MESSAGES: Record<ProblemField, (draft: LinkDraft) => string> = {
  meetingName: ({ meetingName }) =>
    meetingName.trim() === "" ? P.meetingName : P.tooLong(LIMITS.meetingNameMaxChars),
  durationMinutes: () => P.duration,
  description: () => P.tooLong(LIMITS.descriptionMaxChars),
  location: () => P.tooLong(LIMITS.locationMaxChars),
  videoMode: () => P.videoUrl,
  videoUrl: () => P.videoUrl,
  companyName: () => P.tooLong(LIMITS.companyNameMaxChars),
  footer: () => P.tooLong(LIMITS.footerMaxChars),
  activityTypeId: ({ typeWasArchived }) => (typeWasArchived ? P.archivedType : P.activityType),
  timeZone: () => P.timeZone,
  weeklyHours: () => P.noHours,
  bufferBeforeMinutes: () => P.buffer,
  bufferAfterMinutes: () => P.buffer,
  minimumNoticeMinutes: () => P.notice,
  daysAhead: () => P.daysAhead,
  openFrom: () => P.dayYear,
  openUntil: ({ openFrom, openUntil }) =>
    openFrom !== null && openUntil !== null && openUntil < openFrom ? P.dayOrder : P.dayYear,
  offeredStarts: () => P.noTimes,
};

function isProblemField(name: unknown): name is ProblemField {
  return typeof name === "string" && Object.hasOwn(MESSAGES, name);
}

function dayProblem(windows: WindowDraft[]): string | null {
  if (windows.some(({ from, to }) => from === "" || to === "")) return P.hoursMissing;
  const problem = windowsProblem(windows.map(windowMinutes));
  if (problem === null) return null;
  return problem === "reversed" ? P.hoursReversed : P.hoursOverlap;
}

export function dayProblems(draft: LinkDraft): LinkProblems["days"] {
  if (draft.kind !== "general") return {};
  const found = WEEKDAYS.map((day) => [day, dayProblem(draft.week[day])] as const);
  return Object.fromEntries(found.filter(([, problem]) => problem !== null));
}

function questionProblem(draft: LinkDraft, index: unknown): Record<string, string> {
  const field = typeof index === "number" ? draft.inviteeFields[index] : undefined;
  if (field === undefined) return {};
  const blank = field.label.trim() === "";
  return { [field.id]: blank ? P.question : P.tooLong(LIMITS.inviteeFieldLabelMaxChars) };
}

function hasNewPastStart(draft: LinkDraft, now: Date, keptStarts: string[]): boolean {
  return draft.offeredStarts.some(
    (start) => !keptStarts.includes(start) && Date.parse(start) <= now.getTime(),
  );
}

export function problemsIn(
  draft: LinkDraft,
  { now, keptStarts }: { now: Date; keptStarts: string[] },
): LinkProblems {
  const days = dayProblems(draft);
  const problems: LinkProblems = { fields: {}, days, questions: {} };
  const parsed = linkInput.safeParse(toLinkInput(draft));
  for (const { path } of parsed.error?.issues ?? []) {
    const [name, index] = path;
    if (name === "inviteeFields") Object.assign(problems.questions, questionProblem(draft, index));
    if (!isProblemField(name)) continue;
    if (name === "weeklyHours" && Object.keys(days).length > 0) continue;
    problems.fields[name] = MESSAGES[name](draft);
  }
  if (draft.kind === "specific" && hasNewPastStart(draft, now, keptStarts)) {
    problems.fields.offeredStarts = P.timePassed;
  }
  return problems;
}

export function hasProblems({ fields, days, questions }: LinkProblems): boolean {
  return [fields, days, questions].some((group) => Object.keys(group).length > 0);
}
