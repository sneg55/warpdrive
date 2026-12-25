import { SCHEDULING_LIMITS } from "./scheduling";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const RATE_LIMITS = {
  oauthRegister: { limit: 5, windowMs: HOUR },
  oauthToken: { limit: 60, windowMs: MINUTE },
  authStart: { limit: 20, windowMs: MINUTE },
  health: { limit: 60, windowMs: MINUTE },
  emailTracking: { limit: 240, windowMs: MINUTE },
  bookingSlotsIp: { limit: SCHEDULING_LIMITS.slotRequestsPerMinutePerIp, windowMs: MINUTE },
  bookingSlotsLink: { limit: SCHEDULING_LIMITS.slotRequestsPerMinutePerLink, windowMs: MINUTE },
  bookingWriteIp: {
    limit: SCHEDULING_LIMITS.bookingAndChangeRequestsPerHourPerIp,
    windowMs: HOUR,
  },
  bookingWriteLink: {
    limit: SCHEDULING_LIMITS.bookingAndChangeRequestsPerHourPerLink,
    windowMs: HOUR,
  },
  bookingCodeIp: { limit: SCHEDULING_LIMITS.emailCodeRequestsPerHourPerIp, windowMs: HOUR },
  bookingCodeLink: { limit: SCHEDULING_LIMITS.emailCodeRequestsPerHourPerLink, windowMs: HOUR },
} as const;

export type RateLimitName = keyof typeof RATE_LIMITS;
