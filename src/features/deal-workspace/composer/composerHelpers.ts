import { composeDueAt, composeDueAtIso } from "@/features/activities/activityTime";
import type { EditableActivity } from "@/features/activities/getForEdit";
import { isBlankHtml } from "@/features/activities/isBlankHtml";
import type { ActivityUpdateInput } from "@/features/activities/schemas";
import { normalizeVideoCallUrl } from "@/features/activities/videoCallUrl";
import { type ShownTimes, shownTimesOf, storableLength } from "./composerTimes";
import type { LinkKind, LinkTarget, LinkValue } from "./LinkChips";

const TIME_KEYS = ["dueAt", "endAt", "durationMinutes"] as const;

export interface ActivityDraft extends ShownTimes {
  typeId: string;
  subject: string;
  priority: string;
  links: LinkValue;
  leadId: string | null;
  location: string;
  note: string;
  videoCallUrl: string;
  done: boolean;
  ownerId: string;
  participants: string[];
}

function composedDue(d: ActivityDraft, zone: string): { dueAt: string | null; allDay: boolean } {
  const { iso, allDay } = composeDueAt(d.startDate, d.startTime, zone);
  return { dueAt: iso, allDay };
}

export function draftOf(stored: EditableActivity, zone: string): ActivityDraft {
  return {
    typeId: stored.typeId,
    subject: stored.subject,
    priority: stored.priority ?? "",
    ...shownTimesOf(stored, zone),
    links: { deal: stored.dealId, person: stored.personId, org: stored.orgId },
    leadId: null,
    location: stored.location ?? "",
    note: stored.note ?? "",
    videoCallUrl: stored.videoCallUrl ?? "",
    done: stored.done,
    ownerId: stored.assigneeId,
    participants: stored.guestPersonIds,
  };
}

function composedEnd(
  d: ActivityDraft,
  zone: string,
): { endAt: string | null; durationMinutes: number | null } {
  return {
    endAt: d.endDate === "" ? null : composeDueAtIso(d.endDate, d.endTime, zone),
    durationMinutes: storableLength(d, zone),
  };
}

function plainFields(d: ActivityDraft) {
  return {
    typeId: d.typeId,
    subject: d.subject.trim(),
    priority: d.priority === "" ? null : d.priority,
    dealId: d.links.deal,
    personId: d.links.person,
    orgId: d.links.org,
    location: d.location.trim() === "" ? null : d.location.trim(),
    note: isBlankHtml(d.note) ? null : d.note,
    videoCallUrl: normalizeVideoCallUrl(d.videoCallUrl),
    assigneeId: d.ownerId === "" ? undefined : d.ownerId,
  };
}

function endWithoutStart(
  opened: ActivityDraft,
  d: ActivityDraft,
  zone: string,
): Pick<ActivityUpdateInput, "endAt" | "durationMinutes"> {
  if (d.startTime === "" || d.endTime === "")
    return { ...composedEnd(d, zone), durationMinutes: null };
  const datePicked = d.endDate !== "" && d.endDate !== opened.endDate;
  const { durationMinutes } = composedEnd(d, zone);
  if (!datePicked && lastDay(d) === d.startDate && durationMinutes !== null)
    return { durationMinutes };
  return { endAt: composeDueAtIso(lastDay(d), d.endTime, zone) };
}

function lastDay(d: ActivityDraft): string {
  return d.endDate === "" && d.endTime !== "" ? d.startDate : d.endDate;
}

type SentKeys = ReadonlySet<string>;

function changedTimes(opened: ActivityDraft, d: ActivityDraft, zone: string, resend: SentKeys) {
  const startChanged =
    resend.has("dueAt") || d.startDate !== opened.startDate || d.startTime !== opened.startTime;
  const endChanged =
    resend.has("endAt") ||
    resend.has("durationMinutes") ||
    lastDay(d) !== lastDay(opened) ||
    d.endTime !== opened.endTime;
  if (!startChanged) return endChanged ? endWithoutStart(opened, d, zone) : {};
  const hasEnd = d.endDate !== "" || d.endTime !== "";
  const becomesAllDay = composedDue(d, zone).allDay && !composedDue(opened, zone).allDay;
  return {
    ...composedDue(d, zone),
    ...(endChanged || hasEnd || becomesAllDay ? composedEnd(d, zone) : {}),
  };
}

export function missingFrom(d: ActivityDraft): string | null {
  if (d.subject.trim() === "") return "Subject is required";
  if (d.typeId === "") return "Activity type unavailable";
  if (d.startDate.trim() === "") return "Date is required";
  if (d.endTime !== "" && d.startTime === "" && d.endDate === "")
    return "An end time needs a start time";
  const badLink = d.videoCallUrl.trim() !== "" && normalizeVideoCallUrl(d.videoCallUrl) === null;
  return badLink ? "Enter a valid video call link" : null;
}

export function changesTimes(input: ActivityUpdateInput): boolean {
  return TIME_KEYS.some((key) => key in input);
}

function sameIds(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id));
}

export function buildActivityUpdateInput(
  id: string,
  opened: ActivityDraft,
  d: ActivityDraft,
  zone: string,
  resend: SentKeys = new Set(),
): ActivityUpdateInput | null {
  const before = plainFields(opened);
  const fields = Object.entries(plainFields(d)).filter(
    ([key, value]) =>
      value !== undefined && (resend.has(key) || value !== before[key as keyof typeof before]),
  );
  const sameDone = d.done === opened.done && !resend.has("done");
  const sameGuests = sameIds(opened.participants, d.participants) && !resend.has("guestPersonIds");
  const changes = {
    ...Object.fromEntries(fields),
    ...changedTimes(opened, d, zone, resend),
    ...(sameDone ? {} : { done: d.done }),
    ...(sameGuests ? {} : { guestPersonIds: d.participants }),
  };
  return Object.keys(changes).length === 0 ? null : { id, ...changes };
}

export function buildActivityInput(d: ActivityDraft, zone: string) {
  return {
    ...plainFields(d),
    ...composedDue(d, zone),
    ...composedEnd(d, zone),
    leadId: d.leadId,
    done: d.done,
    guestPersonIds: d.participants,
    participantUserIds: [] as string[],
    customFields: {},
  };
}

export function availabilityWindow(
  startDate: string,
  startTime: string,
  endDate: string,
  endTime: string,
  zone: string,
): { from: string | null; to: string | null } {
  const from = composeDueAtIso(startDate, startTime, zone);
  const to =
    endDate !== ""
      ? composeDueAtIso(endDate, endTime, zone)
      : endTime !== ""
        ? composeDueAtIso(startDate, endTime, zone)
        : from;
  return { from, to };
}

const LINK_FALLBACK: Record<LinkKind, string> = {
  deal: "Deal",
  person: "Person",
  org: "Organization",
};

export function buildLinkTargets(
  dealId: string | null,
  personId: string | null,
  orgId: string | null,
  labels: { deal?: string; person?: string; org?: string },
): LinkTarget[] {
  const targets: LinkTarget[] = [];
  if (dealId !== null)
    targets.push({ kind: "deal", id: dealId, label: labels.deal ?? LINK_FALLBACK.deal });
  if (personId !== null)
    targets.push({ kind: "person", id: personId, label: labels.person ?? LINK_FALLBACK.person });
  if (orgId !== null)
    targets.push({ kind: "org", id: orgId, label: labels.org ?? LINK_FALLBACK.org });
  return targets;
}

interface OwnLinks {
  dealId: string | null;
  personId: string | null;
  orgId: string | null;
  dealTitle: string | null;
  personName: string | null;
  orgName: string | null;
}

interface PageLinkContext {
  dealId: string | null;
  personId: string | null;
  orgId: string | null;
  dealTitle?: string;
  personName?: string;
  orgName?: string;
}

function editTarget(
  kind: LinkKind,
  ownId: string | null,
  ownName: string | null,
  pageId: string | null,
  pageLabel?: string,
): LinkTarget | null {
  if (ownId !== null) return ownName === null ? null : { kind, id: ownId, label: ownName };
  if (pageId === null) return null;
  return { kind, id: pageId, label: pageLabel ?? LINK_FALLBACK[kind] };
}

export function buildEditLinkTargets(own: OwnLinks, page: PageLinkContext): LinkTarget[] {
  return [
    editTarget("deal", own.dealId, own.dealTitle, page.dealId, page.dealTitle),
    editTarget("person", own.personId, own.personName, page.personId, page.personName),
    editTarget("org", own.orgId, own.orgName, page.orgId, page.orgName),
  ].filter((t): t is LinkTarget => t !== null);
}
