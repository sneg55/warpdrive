import { and, count, eq, getTableColumns } from "drizzle-orm";
import type { ErrorId } from "@/constants/errorIds";
import type { NeedsGmailReason } from "@/constants/scheduling";
import type { Db } from "@/db/client";
import { activities, schedulingBookings, settings } from "@/db/schema";
import { googleBusy } from "./google/busy";
import type { ResolveCalendar } from "./google/client";
import { readCalendarConnection, usesImapMailbox } from "./google/connect";
import { unsentBy } from "./google/unsent";
import { meetingInterval } from "./meetingInterval";
import { type Interval, subtractInterval } from "./slots";
import { warpdriveBusy } from "./warpdriveBusy";

const STATUS_PROBE_MS = 24 * 60 * 60 * 1000;

interface CalendarSetup {
  resolve: ResolveCalendar;
  googleConfigured: boolean;
}

export type CalendarStatus =
  | { state: "ready" | "needs_permission"; problem: ErrorId | null }
  | { state: "needs_gmail"; reason: NeedsGmailReason; problem: null };

async function needsGmailReason(
  db: Db,
  setup: CalendarSetup,
  userId: string,
  signal: AbortSignal,
): Promise<NeedsGmailReason> {
  if (!setup.googleConfigured) return "google_not_configured";
  return (await usesImapMailbox(db, userId, signal)) ? "imap" : "no_mailbox";
}

export async function calendarStatus(
  db: Db,
  setup: CalendarSetup,
  userId: string,
  signal: AbortSignal,
): Promise<CalendarStatus> {
  const { state } = await readCalendarConnection(db, userId, signal);
  if (state === "needs_gmail") {
    return { state, reason: await needsGmailReason(db, setup, userId, signal), problem: null };
  }
  if (state === "needs_permission") return { state, problem: null };
  const start = new Date();
  const range = { start, end: new Date(start.getTime() + STATUS_PROBE_MS) };
  const answer = await googleBusy(setup.resolve, { hostId: userId, range, fresh: true }, signal);
  return { state, problem: answer.ok ? null : answer.error.id };
}

export async function countUnsentInvites(
  db: Db,
  hostId: string,
  signal: AbortSignal,
): Promise<{ count: number }> {
  signal.throwIfAborted();
  const [row] = await db
    .select({ count: count() })
    .from(schedulingBookings)
    .innerJoin(activities, eq(activities.id, schedulingBookings.activityId))
    .where(unsentBy(hostId, new Date()));
  signal.throwIfAborted();
  return { count: row?.count ?? 0 };
}

export async function linkDefaults(
  db: Db,
  signal: AbortSignal,
): Promise<{ companyName: string | null }> {
  signal.throwIfAborted();
  const [row] = await db
    .select({ companyName: settings.companyName })
    .from(settings)
    .where(eq(settings.id, true));
  signal.throwIfAborted();
  return { companyName: row?.companyName ?? null };
}

const isoInterval = ({ start, end }: Interval) => ({
  start: start.toISOString(),
  end: end.toISOString(),
});

async function meetingBookedThrough(
  db: Db,
  { linkId, hostId }: { linkId: string; hostId: string },
  signal: AbortSignal,
): Promise<{ activityId: string; interval: Interval } | null> {
  const [found] = await db
    .select({
      booking: getTableColumns(schedulingBookings),
      activity: getTableColumns(activities),
    })
    .from(schedulingBookings)
    .innerJoin(activities, eq(activities.id, schedulingBookings.activityId))
    .where(
      and(
        eq(schedulingBookings.linkId, linkId),
        eq(schedulingBookings.hostId, hostId),
        eq(schedulingBookings.status, "booked"),
      ),
    )
    .limit(1);
  signal.throwIfAborted();
  if (found === undefined) return null;
  const { booking, activity } = found;
  return { activityId: activity.id, interval: meetingInterval(activity, booking) };
}

export async function ownerBusyTimes(
  db: Db,
  resolve: ResolveCalendar,
  query: { userId: string; range: Interval; linkId: string | null },
  signal: AbortSignal,
) {
  const { userId: hostId, range, linkId } = query;
  const booked =
    linkId === null ? null : await meetingBookedThrough(db, { linkId, hostId }, signal);
  const [own, google] = await Promise.all([
    warpdriveBusy(db, { hostId, range, excludeActivityId: booked?.activityId ?? null }, signal),
    googleBusy(resolve, { hostId, range, fresh: false }, signal),
  ]);
  const googleTimes = google.ok ? google.value : [];
  return {
    warpdrive: own.map(isoInterval),
    google: (booked === null ? googleTimes : subtractInterval(googleTimes, booked.interval)).map(
      isoInterval,
    ),
    problem: google.ok ? null : google.error.id,
  };
}
