import { z } from "zod";

const instant = z.iso.datetime({ offset: true }).transform((value) => new Date(value));
const reasons = z.array(z.object({ reason: z.string().optional() }));

const eventTime = z
  .object({ dateTime: instant.optional(), date: z.iso.date().optional() })
  .optional();

export const googleJobPayloadSchema = z.object({
  bookingId: z.uuid(),
  revision: z.number().int().nonnegative(),
});

export const eventResponseSchema = z.object({
  id: z.string(),
  status: z.string(),
  summary: z.string().optional(),
  description: z.string().optional(),
  location: z.string().optional(),
  start: eventTime,
  end: eventTime,
  hangoutLink: z.string().optional(),
  conferenceData: z
    .object({
      createRequest: z
        .object({ status: z.object({ statusCode: z.string() }).optional() })
        .optional(),
    })
    .optional(),
});

export const freeBusyResponseSchema = z.object({
  calendars: z.record(
    z.string(),
    z.object({
      busy: z.array(z.object({ start: instant, end: instant })).optional(),
      errors: reasons.optional(),
    }),
  ),
});

export const errorResponseSchema = z.object({
  error: z.object({
    status: z.string().optional(),
    errors: reasons.optional(),
    details: reasons.optional(),
  }),
});

export type EventResponse = z.infer<typeof eventResponseSchema>;
