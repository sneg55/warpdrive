import { and, count, eq, gt, isNull, or } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { SCHEDULING_LIMITS } from "@/constants/scheduling";
import { activities, schedulingBookings, schedulingLinks } from "@/db/schema";
import type { SchedulingLink } from "@/db/schema/scheduling";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { err, ok, type Result } from "@/types/result";
import { type Booked, findRepeat, insertBooking } from "./bookingInsert";
import { resolveBookingRecords } from "./bookingRecords";
import { matchAnswers, type ParsedBooking } from "./bookingRequest";
import { isSchedulerOn } from "./companySwitch";
import { codeRequired, codeWrong, spendEmailCode } from "./emailCodeStore";
import { busyWindow, isLinkClosed, linkClosed, lockHost, slotsAgainst } from "./offered";
import { linkUnavailable, type PublicLink } from "./publicLink";
import { inviteeFieldsSchema } from "./schemas";
import { type Interval, parseColumn } from "./slots";

interface Attempt extends Pick<PublicLink, "share" | "host"> {
  request: ParsedBooking;
  emailCodeId: string | null;
  google: Interval[];
  asked: Interval;
  now: () => Date;
}

export function slotRequestFor(link: SchedulingLink, hostId: string, start: Date) {
  const range = { start, end: new Date(start.getTime() + 1) };
  return { link, hostId, range, durationMinutes: link.durationMinutes };
}

export function covers(outer: Interval, inner: Interval): boolean {
  return outer.start <= inner.start && outer.end >= inner.end;
}

export function slotTaken() {
  return err(new AppError(ERROR_IDS.SCHED_SLOT_TAKEN, "slot is no longer offered"));
}

export async function currentLink(tx: DbOrTx, linkId: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const [link] = await tx
    .select()
    .from(schedulingLinks)
    .where(and(eq(schedulingLinks.id, linkId), isNull(schedulingLinks.deletedAt)));
  signal.throwIfAborted();
  return link;
}

const bookedOrCancelledByInvitee = or(
  eq(schedulingBookings.status, "booked"),
  eq(schedulingBookings.cancelledBy, "invitee"),
);

async function upcomingFor(
  tx: DbOrTx,
  a: { hostId: string; email: string; now: Date },
  signal: AbortSignal,
): Promise<number> {
  signal.throwIfAborted();
  const [row] = await tx
    .select({ upcoming: count() })
    .from(schedulingBookings)
    .innerJoin(activities, eq(activities.id, schedulingBookings.activityId))
    .where(
      and(
        eq(schedulingBookings.hostId, a.hostId),
        eq(schedulingBookings.inviteeEmail, a.email),
        bookedOrCancelledByInvitee,
        gt(activities.dueAt, a.now),
      ),
    );
  signal.throwIfAborted();
  return row?.upcoming ?? 0;
}

export async function bookInTransaction(
  tx: DbOrTx,
  { share, host, request, emailCodeId, google, asked, now }: Attempt,
  signal: AbortSignal,
): Promise<Result<Booked, AppError>> {
  await lockHost(tx, host.id);
  signal.throwIfAborted();
  const repeat = await findRepeat(tx, share.id, request.idempotencyKey, signal);
  if (!repeat.ok) return repeat;
  if (repeat.value !== null) return ok(repeat.value);
  const link = await currentLink(tx, share.linkId, signal);
  if (link === undefined || !(await isSchedulerOn(tx, signal))) return linkUnavailable();
  if (link.requiresEmailCode && emailCodeId === null) return codeRequired();
  const fields = parseColumn(inviteeFieldsSchema, link.inviteeFields, link.id);
  const answers = matchAnswers(fields, request.answers);
  if (!answers.ok) return answers;
  if (await isLinkClosed(tx, link, signal)) return linkClosed();
  const at = now();
  const invitee = { hostId: host.id, email: request.email, now: at };
  const upcoming = await upcomingFor(tx, invitee, signal);
  if (upcoming >= SCHEDULING_LIMITS.upcomingBookingsMaxPerInvitee) {
    return err(new AppError(ERROR_IDS.SCHED_TOO_MANY_BOOKINGS, "too many upcoming bookings"));
  }
  const wanted = slotRequestFor(link, host.id, request.start);
  if (!covers(asked, busyWindow(wanted))) return slotTaken();
  const slots = await slotsAgainst(
    tx,
    { ...wanted, google, now: at, excludeActivityId: null },
    signal,
  );
  if (!slots.some((slot) => slot.getTime() === request.start.getTime())) return slotTaken();
  const target = { email: request.email, dealId: share.dealId, personId: share.personId };
  const records = await resolveBookingRecords(tx, host, target, signal);
  if (emailCodeId !== null && !(await spendEmailCode(tx, emailCodeId, at, signal))) {
    return codeWrong();
  }
  return insertBooking(
    tx,
    { shareId: share.id, hostId: host.id, link, request, answers: answers.value, records },
    signal,
  );
}
