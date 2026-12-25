import { APP_LOCALE } from "@/lib/formatDateTime";
import type { ActivityBooking } from "../bookingForActivity";
import type { UpcomingMeeting } from "../upcomingMeetings";
import { SCHEDULER_STRINGS } from "./strings";

const T = SCHEDULER_STRINGS.booking;
const NAMED_BEFORE_OTHERS = 3;

const list = new Intl.ListFormat(APP_LOCALE, { type: "conjunction" });

export function deletionConsequence(
  booking: Pick<ActivityBooking, "isOver" | "invite" | "inviteeName">,
): string | null {
  if (booking.isOver) return null;
  return booking.invite === "sent"
    ? T.deleteCancelsAndEmails(booking.inviteeName)
    : T.deleteCancels;
}

function namesOf(invitees: string[]): string {
  const others = invitees.length - NAMED_BEFORE_OTHERS;
  if (others <= 1) return list.format(invitees);
  return list.format([...invitees.slice(0, NAMED_BEFORE_OTHERS), T.otherInvitees(others)]);
}

export function bulkDeletionConsequence(
  meetings: UpcomingMeeting[],
  selected: number,
): string | null {
  const [first] = meetings;
  if (first === undefined) return null;
  if (selected === 1) return deletionConsequence({ ...first, isOver: false });
  const emailed = meetings.filter(({ invite }) => invite === "sent");
  const invitees = [...new Set(emailed.map(({ inviteeName }) => inviteeName))];
  return invitees.length === 0
    ? T.deleteSeveralCancels(meetings.length)
    : T.deleteSeveralCancelsAndEmails(meetings.length, namesOf(invitees));
}
