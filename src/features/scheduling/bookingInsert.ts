import { randomUUID } from "node:crypto";
import { eq, getTableColumns } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { BookingAnswer } from "@/constants/scheduling";
import { type Activity, activities, schedulingBookings } from "@/db/schema";
import type { SchedulingBooking, SchedulingLink } from "@/db/schema/scheduling";
import { insertActivityRow } from "@/features/activities/repo";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { err, ok, type Result } from "@/types/result";
import { bookingNote } from "./bookingNote";
import type { resolveBookingRecords } from "./bookingRecords";
import type { ParsedBooking } from "./bookingRequest";
import { enqueueGoogleSync } from "./google/enqueue";
import { newToken } from "./token";

export interface Booked {
  booking: SchedulingBooking;
  activity: Activity;
  created: boolean;
}

export async function findRepeat(
  db: DbOrTx,
  shareId: string,
  idempotencyKey: string,
  signal: AbortSignal,
): Promise<Result<Booked | null, AppError>> {
  signal.throwIfAborted();
  const [found] = await db
    .select({
      booking: getTableColumns(schedulingBookings),
      activity: getTableColumns(activities),
    })
    .from(schedulingBookings)
    .innerJoin(activities, eq(activities.id, schedulingBookings.activityId))
    .where(eq(schedulingBookings.idempotencyKey, idempotencyKey));
  signal.throwIfAborted();
  if (found === undefined) return ok(null);
  if (found.booking.shareId !== shareId) {
    return err(new AppError(ERROR_IDS.SCHED_INPUT_INVALID, "idempotency key already used"));
  }
  return ok({ ...found, created: false });
}

interface NewBooking {
  shareId: string;
  hostId: string;
  link: SchedulingLink;
  request: ParsedBooking;
  answers: BookingAnswer[];
  records: Awaited<ReturnType<typeof resolveBookingRecords>>;
}

function activityValues({ hostId, link, request, answers, records }: NewBooking) {
  return {
    typeId: link.activityTypeId,
    subject: `${link.meetingName} with ${request.name}`,
    dueAt: request.start,
    durationMinutes: link.durationMinutes,
    ownerId: hostId,
    assigneeId: hostId,
    location: link.location,
    videoCallUrl: link.videoMode === "fixed_url" ? link.videoUrl : null,
    note: bookingNote({ name: request.name, email: request.email, answers }),
    ...records,
  };
}

export async function insertBooking(
  tx: DbOrTx,
  a: NewBooking,
  signal: AbortSignal,
): Promise<Result<Booked, AppError>> {
  const activity = await insertActivityRow(tx, activityValues(a), signal);
  if (!activity.ok) return activity;
  const { shareId, hostId, link, request, answers } = a;
  const id = randomUUID();
  const [booking] = await tx
    .insert(schedulingBookings)
    .values({
      id,
      linkId: link.id,
      shareId,
      hostId,
      activityId: activity.value.id,
      inviteeName: request.name,
      inviteeEmail: request.email,
      inviteeTimeZone: request.timeZone,
      answers,
      meetingName: link.meetingName,
      durationMinutes: link.durationMinutes,
      description: link.description,
      videoMode: link.videoMode,
      videoUrl: link.videoUrl,
      manageToken: newToken(),
      idempotencyKey: request.idempotencyKey,
      googleEventId: id.replaceAll("-", ""),
    })
    .returning();
  signal.throwIfAborted();
  if (booking === undefined) {
    throw new AppError(ERROR_IDS.DB_INSERT_FAILED, "booking insert returned no rows");
  }
  const { id: bookingId, googleRevision: revision } = booking;
  await enqueueGoogleSync(tx, { bookingId, revision }, signal);
  return ok({ booking, activity: activity.value, created: true });
}
