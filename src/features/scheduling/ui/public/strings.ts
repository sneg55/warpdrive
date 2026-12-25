import { ERROR_IDS } from "@/constants/errorIds";
import { SCHEDULING_LIMITS } from "@/constants/scheduling";
import type { PublicFailure } from "./publicApi";

export const PUBLIC_STRINGS = {
  untitled: "Book a meeting",
  pageTitle: (meetingName: string, hostName: string) => `${meetingName} with ${hostName}`,
  unavailable: "This booking link isn't available right now.",
  unavailableHint: "Ask the person who sent it to you for another way to book.",
  closed: "This link has already been used to book a meeting.",
  tooManyRequests: "Too many requests. Wait a minute and try again.",
  tooManyAttempts: "Too many attempts from your network. Try again later.",
  failed: "Something went wrong. Try again.",
  taken: "That time was just taken. Pick another one.",
  invalid: "Check the details and try again.",
  questionsChanged: "The questions have changed. Please check your answers.",
  cancelled: "This meeting was cancelled.",
  started: "This meeting has already started.",
  tooManyBookings: (hostName: string) =>
    `You already have ${SCHEDULING_LIMITS.upcomingBookingsMaxPerInvitee} upcoming meetings with ${hostName}. Cancel or move one of them first.`,
  tryAgain: "Try again",
  duration: (minutes: number) => `${minutes} min`,
  video: { none: null, google_meet: "Google Meet", fixed_url: "Video call" },
  picker: {
    heading: "Pick a time",
    timesIn: "Times in",
    timeZone: (zone: string) => `Time zone, ${zone}`,
    calendar: "Days with free times",
    dayWithTimes: (day: string) => `${day}, free times`,
    pickDay: "Pick a day to see its times.",
    empty: "No free times in this month.",
    loading: "Loading times",
  },
  form: {
    heading: "Your details",
    changeTime: "Change time",
    name: "Name",
    email: "Email",
    submit: (slot: string) => `Book ${slot}`,
    submitting: "Booking",
    nameMissing: "Enter your name.",
    emailMissing: "Enter your email address.",
    emailInvalid: "Enter a valid email address.",
    nameWebAddress: "Enter your name without a web address.",
    hiddenCharacter: "Remove the tab or hidden character.",
    answerMissing: "Fill this in.",
    tooLong: (max: number) => `Use ${max} characters or fewer.`,
  },
  confirmation: {
    heading: "You're booked.",
    invite: (email: string) => `The calendar invite is on its way to ${email}.`,
    reschedule: "Reschedule",
    cancel: "Cancel",
  },
  timeRange: (start: string, end: string) => `${start} to ${end}`,
  withOffset: (text: string, offset: string) => `${text} (${offset})`,
  manage: {
    withHost: (hostName: string) => `With ${hostName}`,
    bookedWith: (email: string) => `Booked with ${email}`,
    reschedule: "Reschedule",
    cancel: "Cancel meeting",
    cancelling: "Cancelling",
    keepTime: "Keep the current time",
    moveHeading: "Check the new time",
    from: "From",
    to: "To",
    move: (slot: string) => `Move to ${slot}`,
    moving: "Moving",
    moved: "Your meeting has been moved.",
    movedInvite: (email: string) => `The updated invite is on its way to ${email}.`,
    linkGone: "This meeting can't be moved, because its booking link is no longer available.",
    confirmTitle: "Cancel this meeting?",
    confirmBody: "The meeting will be removed from both calendars.",
    confirmBodyTelling: (hostName: string) =>
      `${hostName} will be told, and the meeting will be removed from both calendars.`,
    confirm: "Cancel meeting",
    keep: "Keep meeting",
  },
} as const;

const MESSAGE_BY_ID: ReadonlyMap<string | null, string> = new Map<string | null, string>([
  [ERROR_IDS.SCHED_INPUT_INVALID, PUBLIC_STRINGS.invalid],
  [ERROR_IDS.SCHED_QUESTIONS_CHANGED, PUBLIC_STRINGS.questionsChanged],
  [ERROR_IDS.SCHED_UNAVAILABLE, PUBLIC_STRINGS.unavailable],
  [ERROR_IDS.SCHED_SLOT_TAKEN, PUBLIC_STRINGS.taken],
  [ERROR_IDS.SCHED_LINK_CLOSED, PUBLIC_STRINGS.closed],
  [ERROR_IDS.SCHED_BOOKING_CANCELLED, PUBLIC_STRINGS.cancelled],
  [ERROR_IDS.SCHED_BOOKING_STARTED, PUBLIC_STRINGS.started],
  [ERROR_IDS.SCHED_RATE_LIMITED, PUBLIC_STRINGS.tooManyRequests],
]);

export function slotsFailureMessage(failure: PublicFailure): string {
  return MESSAGE_BY_ID.get(failure.id) ?? PUBLIC_STRINGS.failed;
}

export function changeFailureMessage(failure: PublicFailure, hostName: string): string {
  if (failure.id === ERROR_IDS.SCHED_RATE_LIMITED) return PUBLIC_STRINGS.tooManyAttempts;
  if (failure.id === ERROR_IDS.SCHED_TOO_MANY_BOOKINGS) {
    return PUBLIC_STRINGS.tooManyBookings(hostName);
  }
  return slotsFailureMessage(failure);
}
