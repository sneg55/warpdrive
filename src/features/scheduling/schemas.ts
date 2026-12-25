import { z } from "zod";
import { SCHEDULING_LIMITS as LIMITS, VIDEO_MODE } from "@/constants/scheduling";
import { resolveTimeZone } from "@/lib/localDayRange";

const MINUTES_PER_DAY = 1440;
const MS_PER_DAY = 86_400_000;

const minuteOfDay = z.number().int().min(0).max(MINUTES_PER_DAY);

export const weeklyHoursSchema = z.record(
  z.enum(["1", "2", "3", "4", "5", "6", "7"]),
  z.array(z.object({ startMinute: minuteOfDay, endMinute: minuteOfDay })),
);

export const inviteeFieldsSchema = z.array(
  z.object({ id: z.string(), label: z.string(), required: z.boolean() }),
);

export const offeredStartsSchema = z.array(z.iso.datetime({ offset: true }));

export const bookingAnswersSchema = z.array(
  z.object({ fieldId: z.string(), label: z.string(), value: z.string() }),
);

const requiredText = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value === undefined || value === "" ? null : value));
const boundedInt = (min: number, max: number) => z.number().int().min(min).max(max);

const inviteeFieldsInput = z
  .array(
    z.object({
      id: requiredText(LIMITS.inviteeFieldIdMaxChars),
      label: requiredText(LIMITS.inviteeFieldLabelMaxChars),
      required: z.boolean(),
    }),
  )
  .max(LIMITS.inviteeFieldsMax)
  .refine((fields) => new Set(fields.map((f) => f.id)).size === fields.length)
  .default([]);

type Window = { startMinute: number; endMinute: number };

const byStart = (windows: Window[]) => [...windows].sort((a, b) => a.startMinute - b.startMinute);

export function windowsProblem(windows: Window[]): "reversed" | "overlap" | null {
  if (windows.some((window) => window.startMinute >= window.endMinute)) return "reversed";
  const apart = byStart(windows).every(
    (window, i, sorted) => window.startMinute >= (sorted[i - 1]?.endMinute ?? 0),
  );
  return apart ? null : "overlap";
}

const weeklyHoursInput = weeklyHoursSchema
  .refine((week) => Object.values(week).every((windows) => windowsProblem(windows) === null))
  .refine((week) => Object.values(week).some((windows) => windows.length > 0))
  .transform((week) => {
    const sorted = { ...week };
    for (const day of weeklyHoursSchema.keyType.options) sorted[day] = byStart(week[day]);
    return sorted;
  });

function isKnownZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

export const zoneInput = z
  .string()
  .max(LIMITS.timeZoneMaxChars)
  .refine(isKnownZone)
  .transform(resolveTimeZone);

const offeredStartsInput = z
  .array(z.iso.datetime({ offset: true }))
  .transform((starts) => [...new Set(starts.map((s) => new Date(s).toISOString()))].sort())
  .pipe(z.array(z.string()).min(LIMITS.offeredStartsMin).max(LIMITS.offeredStartsMax));

const commonInput = {
  meetingName: requiredText(LIMITS.meetingNameMaxChars),
  durationMinutes: boundedInt(LIMITS.durationMinMinutes, LIMITS.durationMaxMinutes).default(
    LIMITS.durationDefaultMinutes,
  ),
  description: optionalText(LIMITS.descriptionMaxChars),
  location: optionalText(LIMITS.locationMaxChars),
  videoMode: z.enum(VIDEO_MODE).default("google_meet"),
  videoUrl: z.string().trim().nullish(),
  companyName: optionalText(LIMITS.companyNameMaxChars),
  footer: optionalText(LIMITS.footerMaxChars),
  activityTypeId: z.uuid(),
  inviteeFields: inviteeFieldsInput,
  requiresEmailCode: z.boolean().default(false),
};

const bufferInput = boundedInt(LIMITS.bufferMinMinutes, LIMITS.bufferMaxMinutes).default(
  LIMITS.bufferDefaultMinutes,
);
const openDateInput = z.iso
  .date()
  .refine((date) => {
    const year = new Date(date).getUTCFullYear();
    return year >= LIMITS.startYearMin && year <= LIMITS.startYearMax;
  })
  .nullish()
  .transform((value) => value ?? null);

const generalLinkInput = z.object({
  ...commonInput,
  kind: z.literal("general"),
  timeZone: zoneInput,
  weeklyHours: weeklyHoursInput,
  bufferBeforeMinutes: bufferInput,
  bufferAfterMinutes: bufferInput,
  minimumNoticeMinutes: boundedInt(
    LIMITS.minimumNoticeMinMinutes,
    LIMITS.minimumNoticeMaxMinutes,
  ).default(LIMITS.minimumNoticeDefaultMinutes),
  daysAhead: boundedInt(LIMITS.daysAheadMin, LIMITS.daysAheadMax).default(LIMITS.daysAheadDefault),
  openFrom: openDateInput,
  openUntil: openDateInput,
});

const specificLinkInput = z.object({
  ...commonInput,
  kind: z.literal("specific"),
  offeredStarts: offeredStartsInput,
});

const HTTPS_PREFIX = "https://";
const CONTROL_CHARACTER = /\p{Cc}/u;

export function cleanVideoUrl(value: string | null | undefined): string | null {
  if (value?.startsWith(HTTPS_PREFIX) !== true) return null;
  if (CONTROL_CHARACTER.test(value) || !URL.canParse(value)) return null;
  const { href } = new URL(value);
  return href.length <= LIMITS.videoUrlMaxChars ? href : null;
}

const readableVideo = z.object({ videoUrl: commonInput.videoUrl });
const readableDates = z.object({ openFrom: z.iso.date(), openUntil: z.iso.date() });

export const linkInput = z
  .discriminatedUnion("kind", [generalLinkInput, specificLinkInput])
  .refine((link) => link.videoMode !== "fixed_url" || cleanVideoUrl(link.videoUrl) !== null, {
    path: ["videoUrl"],
    when: ({ value }) => readableVideo.safeParse(value).success,
  })
  .refine(
    (link) =>
      link.kind !== "general" ||
      link.openFrom === null ||
      link.openUntil === null ||
      link.openFrom <= link.openUntil,
    { path: ["openUntil"], when: ({ value }) => readableDates.safeParse(value).success },
  )
  .transform((link) => ({
    ...link,
    videoUrl: link.videoMode === "fixed_url" ? cleanVideoUrl(link.videoUrl) : null,
  }));

export type LinkInput = z.input<typeof linkInput>;
export type ParsedLinkInput = z.output<typeof linkInput>;

export const linkIdInput = z.object({ id: z.uuid() });
export const bookedActivityInput = z.object({ activityId: z.uuid() });
export const selectedActivitiesInput = z.object({ activityIds: z.array(z.uuid()).min(1) });

export const shareInput = z.object({
  linkId: z.uuid(),
  dealId: z.uuid().nullable(),
  personId: z.uuid().nullable(),
  omitHidden: z.boolean().default(false),
});

export const busyRangeInput = z
  .object({ from: z.iso.datetime(), to: z.iso.datetime() })
  .transform(({ from, to }) => ({ start: new Date(from), end: new Date(to) }))
  .refine(({ start, end }) => {
    const span = end.getTime() - start.getTime();
    return span > 0 && span <= LIMITS.slotRangeMaxDays * MS_PER_DAY;
  });

export const ownerBusyInput = z.object({ range: busyRangeInput, linkId: z.uuid().nullable() });
