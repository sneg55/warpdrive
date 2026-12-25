import type { ActivityBooking } from "../bookingForActivity";
import { SCHEDULER_STRINGS } from "./strings";

const T = SCHEDULER_STRINGS.booking;

export function deletionConsequence(
  booking: Pick<ActivityBooking, "isOver" | "invite" | "inviteeName">,
): string | null {
  if (booking.isOver) return null;
  return booking.invite === "sent"
    ? T.deleteCancelsAndEmails(booking.inviteeName)
    : T.deleteCancels;
}
