import {
  composeDueAt,
  composeDueAtIso,
  deriveDurationMinutes,
  isoToZonedParts,
} from "@/features/activities/activityTime";
import type { EditableActivity } from "@/features/activities/getForEdit";
import { isBlankHtml } from "@/features/activities/isBlankHtml";
import type { ActivityUpdateInput } from "@/features/activities/schemas";
import { normalizeVideoCallUrl } from "@/features/activities/videoCallUrl";
import type { LinkKind, LinkTarget, LinkValue } from "./LinkChips";

export interface ActivityDraft {
  typeId: string;
  subject: string;
  priority: string;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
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
  const start = isoToZonedParts(stored.dueAt, stored.allDay, zone);
  const end = isoToZonedParts(stored.endAt, false, zone);
  return {
    typeId: stored.typeId,
    subject: stored.subject,
    priority: stored.priority ?? "",
    startDate: start.date,
    startTime: start.time,
    endDate: end.date,
    endTime: end.time,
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
    durationMinutes: deriveDurationMinutes(d.startTime, d.endTime),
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
  d: ActivityDraft,
  zone: string,
): { endAt: string | null; durationMinutes?: null } {
  if (d.startTime === "" || d.endTime === "")
    return { ...composedEnd(d, zone), durationMinutes: null };
  const day = d.endDate === "" ? d.startDate : d.endDate;
  const endAt = composeDueAtIso(day, d.endTime, zone);
  return day === d.startDate ? { endAt } : { endAt, durationMinutes: null };
}

function changedTimes(opened: ActivityDraft, d: ActivityDraft, zone: string) {
  const startChanged = d.startDate !== opened.startDate || d.startTime !== opened.startTime;
  const endChanged = d.endDate !== opened.endDate || d.endTime !== opened.endTime;
  if (!startChanged) return endChanged ? endWithoutStart(d, zone) : {};
  const hasEnd = d.endDate !== "" || d.endTime !== "";
  const becomesAllDay = composedDue(d, zone).allDay && !composedDue(opened, zone).allDay;
  return {
    ...composedDue(d, zone),
    ...(endChanged || hasEnd || becomesAllDay ? composedEnd(d, zone) : {}),
  };
}

function sameIds(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id));
}

export function buildActivityUpdateInput(
  id: string,
  opened: ActivityDraft,
  d: ActivityDraft,
  zone: string,
): ActivityUpdateInput | null {
  const before = plainFields(opened);
  const fields = Object.entries(plainFields(d)).filter(
    ([key, value]) => value !== undefined && value !== before[key as keyof typeof before],
  );
  const changes = {
    ...Object.fromEntries(fields),
    ...changedTimes(opened, d, zone),
    ...(d.done === opened.done ? {} : { done: d.done }),
    ...(sameIds(opened.participants, d.participants) ? {} : { guestPersonIds: d.participants }),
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
