import { EMAIL_JOB_RETRY_LIMIT } from "./jobNames";

export const LINK_KIND = ["general", "specific"] as const;
export const VIDEO_MODE = ["none", "google_meet", "fixed_url"] as const;
export const BOOKING_STATUS = ["booked", "cancelled"] as const;
export const CANCELLED_BY = ["invitee", "owner"] as const;
export const GOOGLE_SYNC_STATUS = ["pending", "synced", "failed"] as const;
export type NeedsGmailReason = "google_not_configured" | "imap" | "no_mailbox";

export const CALENDAR_SCOPES = [
  "https://www.googleapis.com/auth/calendar.freebusy",
  "https://www.googleapis.com/auth/calendar.events.owned",
] as const;
export const CALENDAR_CONNECT_STATE_PREFIX = "calendar.";
export const SCHEDULING_PAGE_PATH = "/activities/scheduler";
export const BOOKING_PAGE_PREFIX = "/book/";
export const MANAGE_PAGE_PREFIX = "/booking/";
export const SHARE_TOKEN_BYTES = 32;
export const EMAIL_CODE_DIGITS = 6;
export const SHARE_CODE_CHARS = 10;
export const SHARE_CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export const MEET_POLL_ATTEMPTS = 5;
export const MEET_POLL_INTERVAL_MS = 1_000;
export const GOOGLE_JOB_TIMEOUT_MS = 60_000;
export const GOOGLE_JOB_EXPIRE_SECONDS = 120;
export const GOOGLE_RECORD_TIMEOUT_MS = 10_000;
export const GOOGLE_TOKEN_TIMEOUT_MS = 10_000;
export const GOOGLE_REQUEUE_TIMEOUT_MS = 5_000;
export const GOOGLE_RETRY_DELAY_SECONDS = 15;
export const GOOGLE_RETRY_DELAY_MAX_SECONDS = 900;
const LONGEST_WAITS_SECONDS = Array.from({ length: EMAIL_JOB_RETRY_LIMIT }, (_, retry) =>
  Math.min(GOOGLE_RETRY_DELAY_MAX_SECONDS, GOOGLE_RETRY_DELAY_SECONDS * 2 ** (retry + 1)),
);
const LONGEST_ATTEMPTS_SECONDS = (EMAIL_JOB_RETRY_LIMIT + 1) * GOOGLE_JOB_EXPIRE_SECONDS;
const STUCK_MARGIN_SECONDS = 2 * GOOGLE_RETRY_DELAY_MAX_SECONDS;
export const GOOGLE_STUCK_AFTER_SECONDS =
  LONGEST_WAITS_SECONDS.reduce((sum, wait) => sum + wait, 0) +
  LONGEST_ATTEMPTS_SECONDS +
  STUCK_MARGIN_SECONDS;
export const CALENDAR_EVENT_COPY = {
  videoCall: "Video call",
  manage: "Reschedule or cancel",
} as const;

export type IsoWeekday = "1" | "2" | "3" | "4" | "5" | "6" | "7";
export type WeeklyHours = Record<IsoWeekday, { startMinute: number; endMinute: number }[]>;

export interface InviteeField {
  id: string;
  label: string;
  required: boolean;
}

export interface BookingAnswer {
  fieldId: string;
  label: string;
  value: string;
}

const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;

export const SCHEDULING_LIMITS = {
  meetingNameMaxChars: 120,
  durationMinMinutes: 5,
  durationMaxMinutes: 480,
  durationDefaultMinutes: 30,
  descriptionMaxChars: 2000,
  locationMaxChars: 255,
  footerMaxChars: 500,
  videoUrlMaxChars: 2048,
  inviteeEmailMaxChars: 254,
  startYearMin: 2000,
  startYearMax: 2100,
  companyNameMaxChars: 200,
  inviteeFieldsMax: 10,
  inviteeFieldIdMaxChars: 64,
  inviteeFieldLabelMaxChars: 100,
  timeZoneMaxChars: 64,
  bufferMinMinutes: 0,
  bufferMaxMinutes: 240,
  bufferDefaultMinutes: 0,
  minimumNoticeMinMinutes: 0,
  minimumNoticeMaxMinutes: 30 * MINUTES_PER_DAY,
  minimumNoticeDefaultMinutes: 4 * MINUTES_PER_HOUR,
  daysAheadMin: 1,
  daysAheadMax: 365,
  daysAheadDefault: 60,
  offeredStartsMin: 1,
  offeredStartsMax: 20,
  slotRangeMaxDays: 42,
  slotRequestsPerMinutePerIp: 60,
  slotRequestsPerMinutePerLink: 300,
  bookingAndChangeRequestsPerHourPerIp: 10,
  bookingAndChangeRequestsPerHourPerLink: 30,
  upcomingBookingsMaxPerInvitee: 3,
  emailCodeMinutes: 10,
  emailCodeWrongGuessesMax: 5,
  emailCodesPerHourPerMailbox: 3,
  emailCodeRequestsPerHourPerIp: 10,
  emailCodeRequestsPerHourPerLink: 30,
  inviteeNameMaxChars: 100,
  answerMaxChars: 500,
} as const;
