import {
  type InviteeField,
  type IsoWeekday,
  SCHEDULING_LIMITS as LIMITS,
  type WeeklyHours,
} from "@/constants/scheduling";
import type { SchedulingLink } from "@/db/schema/scheduling";
import { clock } from "../linkSummary";
import type { LinkInput } from "../schemas";

export type LinkKind = SchedulingLink["kind"];
export type VideoMode = SchedulingLink["videoMode"];

export const WEEKDAYS = ["1", "2", "3", "4", "5", "6", "7"] as const satisfies IsoWeekday[];
const WORKING_DAYS: readonly IsoWeekday[] = ["1", "2", "3", "4", "5"];
const WORKING_HOURS = { from: "09:00", to: "17:00" };

export const NOTICE_UNITS = ["minutes", "hours", "days"] as const;
export type NoticeUnit = (typeof NOTICE_UNITS)[number];
const MINUTES_IN: Record<NoticeUnit, number> = { minutes: 1, hours: 60, days: 1440 };

export interface WindowDraft {
  key: string;
  from: string;
  to: string;
}
export type WeekDraft = Record<IsoWeekday, WindowDraft[]>;

export interface LinkDraft {
  kind: LinkKind;
  meetingName: string;
  duration: string;
  description: string;
  location: string;
  videoMode: VideoMode;
  videoUrl: string;
  companyName: string;
  footer: string;
  activityTypeId: string;
  typeWasArchived: boolean;
  inviteeFields: InviteeField[];
  requiresEmailCode: boolean;
  timeZone: string;
  week: WeekDraft;
  bufferBefore: string;
  bufferAfter: string;
  notice: string;
  noticeUnit: NoticeUnit;
  daysAhead: string;
  openFrom: string | null;
  openUntil: string | null;
  offeredStarts: string[];
}

type StoredLink = Omit<SchedulingLink, "id" | "ownerId" | "createdAt" | "updatedAt" | "deletedAt">;

export function newWindow(from: string, to: string): WindowDraft {
  return { key: crypto.randomUUID(), from, to };
}

function weekFrom<T>(of: (day: IsoWeekday) => T): Record<IsoWeekday, T> {
  return {
    1: of("1"),
    2: of("2"),
    3: of("3"),
    4: of("4"),
    5: of("5"),
    6: of("6"),
    7: of("7"),
  };
}

const workingWeek = () =>
  weekFrom((day) =>
    WORKING_DAYS.includes(day) ? [newWindow(WORKING_HOURS.from, WORKING_HOURS.to)] : [],
  );

function noticeOf(minutes: number): Pick<LinkDraft, "notice" | "noticeUnit"> {
  const largest = [...NOTICE_UNITS].reverse().find((unit) => minutes % MINUTES_IN[unit] === 0);
  const noticeUnit = minutes === 0 || largest === undefined ? "hours" : largest;
  return { notice: String(minutes / MINUTES_IN[noticeUnit]), noticeUnit };
}

export function newDraft(
  kind: LinkKind,
  defaults: { companyName: string | null; activityTypeId: string | null; timeZone: string },
): LinkDraft {
  return {
    kind,
    meetingName: "",
    duration: String(LIMITS.durationDefaultMinutes),
    description: "",
    location: "",
    videoMode: "google_meet",
    videoUrl: "",
    companyName: defaults.companyName ?? "",
    footer: "",
    activityTypeId: defaults.activityTypeId ?? "",
    typeWasArchived: false,
    inviteeFields: [],
    requiresEmailCode: false,
    timeZone: defaults.timeZone,
    week: workingWeek(),
    bufferBefore: String(LIMITS.bufferDefaultMinutes),
    bufferAfter: String(LIMITS.bufferDefaultMinutes),
    ...noticeOf(LIMITS.minimumNoticeDefaultMinutes),
    daysAhead: String(LIMITS.daysAheadDefault),
    openFrom: null,
    openUntil: null,
    offeredStarts: [],
  };
}

export function draftOfLink(link: StoredLink & { activityTypeArchived: boolean }): LinkDraft {
  const { weeklyHours, activityTypeArchived } = link;
  const week =
    weeklyHours === null
      ? workingWeek()
      : weekFrom((day) =>
          weeklyHours[day].map((w) => newWindow(clock(w.startMinute), clock(w.endMinute))),
        );
  return {
    kind: link.kind,
    meetingName: link.meetingName,
    duration: String(link.durationMinutes),
    description: link.description ?? "",
    location: link.location ?? "",
    videoMode: link.videoMode,
    videoUrl: link.videoUrl ?? "",
    companyName: link.companyName ?? "",
    footer: link.footer ?? "",
    activityTypeId: activityTypeArchived ? "" : link.activityTypeId,
    typeWasArchived: activityTypeArchived,
    inviteeFields: link.inviteeFields,
    requiresEmailCode: link.requiresEmailCode,
    timeZone: link.timeZone,
    week,
    bufferBefore: String(link.bufferBeforeMinutes),
    bufferAfter: String(link.bufferAfterMinutes),
    ...noticeOf(link.minimumNoticeMinutes),
    daysAhead: String(link.daysAhead),
    openFrom: link.openFrom,
    openUntil: link.openUntil,
    offeredStarts: (link.offeredStarts ?? []).map((start) => new Date(start).toISOString()),
  };
}

export function numberIn(text: string): number {
  return text.trim() === "" ? Number.NaN : Number(text);
}

function minuteOf(time: string): number {
  const [hour = "", minute = ""] = time.split(":");
  return numberIn(hour) * MINUTES_IN.hours + numberIn(minute);
}

export function windowMinutes({ from, to }: WindowDraft): WeeklyHours[IsoWeekday][number] {
  return { startMinute: minuteOf(from), endMinute: minuteOf(to) };
}

export function nextWindow(windows: WindowDraft[]): WindowDraft {
  if (windows.length === 0) return newWindow(WORKING_HOURS.from, WORKING_HOURS.to);
  const latestEnd = Math.max(...windows.map((window) => windowMinutes(window).endMinute));
  const start = latestEnd + MINUTES_IN.hours;
  if (!(start < MINUTES_IN.days)) return newWindow("", "");
  return newWindow(clock(start), clock(Math.min(start + MINUTES_IN.hours, MINUTES_IN.days)));
}

export function toLinkInput(draft: LinkDraft): LinkInput {
  const common = {
    meetingName: draft.meetingName,
    durationMinutes: numberIn(draft.duration),
    description: draft.description,
    location: draft.location,
    videoMode: draft.videoMode,
    videoUrl: draft.videoUrl,
    companyName: draft.companyName,
    footer: draft.footer,
    activityTypeId: draft.activityTypeId,
    inviteeFields: draft.inviteeFields,
    requiresEmailCode: draft.requiresEmailCode,
  };
  if (draft.kind === "specific") {
    return { ...common, kind: "specific", offeredStarts: draft.offeredStarts };
  }
  return {
    ...common,
    kind: "general",
    timeZone: draft.timeZone,
    weeklyHours: weekFrom((day) => draft.week[day].map(windowMinutes)),
    bufferBeforeMinutes: numberIn(draft.bufferBefore),
    bufferAfterMinutes: numberIn(draft.bufferAfter),
    minimumNoticeMinutes: numberIn(draft.notice) * MINUTES_IN[draft.noticeUnit],
    daysAhead: numberIn(draft.daysAhead),
    openFrom: draft.openFrom,
    openUntil: draft.openUntil,
  };
}
