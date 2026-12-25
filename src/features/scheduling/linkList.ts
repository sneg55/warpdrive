import { and, asc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { activities, schedulingBookings, schedulingLinks } from "@/db/schema";
import type { SchedulingLink } from "@/db/schema/scheduling";
import { type LinkListItem, weeklyHoursSummary } from "./linkSummary";
import { ownedBy } from "./linksRepo";
import { offeredStartsSchema, weeklyHoursSchema } from "./schemas";
import { insertShare, plainShareOf, storedPlainUrls } from "./shareTokens";
import { parseColumn } from "./slots";

async function activeBookingStarts(db: Db, hostId: string, signal: AbortSignal) {
  const rows = await db
    .select({ linkId: schedulingBookings.linkId, start: activities.dueAt })
    .from(schedulingBookings)
    .innerJoin(activities, eq(activities.id, schedulingBookings.activityId))
    .where(and(eq(schedulingBookings.hostId, hostId), eq(schedulingBookings.status, "booked")));
  signal.throwIfAborted();
  return new Map(rows.map((row) => [row.linkId, row.start?.toISOString() ?? null]));
}

function listItem(
  link: SchedulingLink,
  { url, bookedFor, now }: { url: string; bookedFor: string | null; now: Date },
): LinkListItem {
  const { id, kind, meetingName, durationMinutes, videoMode } = link;
  const shown = { id, kind, meetingName, durationMinutes, videoMode, url };
  if (kind === "general") {
    return {
      ...shown,
      hoursSummary: weeklyHoursSummary(parseColumn(weeklyHoursSchema, link.weeklyHours, id)),
      timeZone: link.timeZone,
      offeredCount: null,
      openCount: null,
      bookedFor: null,
    };
  }
  const starts = parseColumn(offeredStartsSchema, link.offeredStarts, id);
  return {
    ...shown,
    hoursSummary: null,
    timeZone: null,
    offeredCount: starts.length,
    openCount: starts.filter((start) => new Date(start) > now).length,
    bookedFor,
  };
}

export async function listLinks(
  db: Db,
  ownerId: string,
  signal: AbortSignal,
): Promise<LinkListItem[]> {
  signal.throwIfAborted();
  const rows = await db
    .select()
    .from(schedulingLinks)
    .where(ownedBy(ownerId))
    .orderBy(asc(schedulingLinks.createdAt), asc(schedulingLinks.id));
  signal.throwIfAborted();
  const booked = await activeBookingStarts(db, ownerId, signal);
  const stored = await storedPlainUrls(
    db,
    rows.map((link) => link.id),
    signal,
  );
  const now = new Date();
  const items: LinkListItem[] = [];
  for (const link of rows) {
    const url = stored.get(link.id) ?? (await insertShare(db, plainShareOf(link.id), signal));
    items.push(listItem(link, { url, bookedFor: booked.get(link.id) ?? null, now }));
  }
  return items;
}
