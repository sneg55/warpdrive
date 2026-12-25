import { z } from "zod";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import {
  type BookingAnswer,
  type InviteeField,
  SCHEDULING_LIMITS as LIMITS,
} from "@/constants/scheduling";
import { err, ok, type Result } from "@/types/result";
import {
  inviteeAnswer,
  inviteeCode,
  inviteeEmail,
  inviteeName,
  wellFormedText,
} from "./inviteeRules";
import { zoneInput } from "./schemas";

export interface BookingRequest {
  start: string;
  name: string;
  email: string;
  timeZone: string;
  answers: { fieldId: string; value: string }[];
  idempotencyKey: string;
  code?: string;
}

function hasBookableYear(instant: Date): boolean {
  const year = instant.getUTCFullYear();
  return year >= LIMITS.startYearMin && year <= LIMITS.startYearMax;
}

const answer = z.object({
  fieldId: z.string().max(LIMITS.inviteeFieldIdMaxChars),
  value: inviteeAnswer,
});

const startInput = z.iso
  .datetime({ offset: true })
  .transform((start) => new Date(start))
  .refine(hasBookableYear);

const bookingRequestInput = z.object({
  start: startInput,
  name: inviteeName,
  email: inviteeEmail,
  timeZone: wellFormedText.pipe(zoneInput),
  answers: z.array(answer).max(LIMITS.inviteeFieldsMax),
  idempotencyKey: z.uuid(),
  code: inviteeCode.optional(),
});

export type ParsedBooking = z.output<typeof bookingRequestInput>;

function invalid(context: Record<string, unknown>) {
  return err(new AppError(ERROR_IDS.SCHED_INPUT_INVALID, "invalid booking request", context));
}

export function parseStart(start: string): Result<Date, AppError> {
  const parsed = startInput.safeParse(start);
  return parsed.success ? ok(parsed.data) : invalid({ fields: ["start"] });
}

export function parseBookingRequest(request: unknown): Result<ParsedBooking, AppError> {
  const parsed = bookingRequestInput.safeParse(request);
  if (!parsed.success) return invalid({ fields: parsed.error.issues.map((i) => i.path.join(".")) });
  return ok(parsed.data);
}

function questionsChanged() {
  return err(new AppError(ERROR_IDS.SCHED_QUESTIONS_CHANGED, "answers fit other questions"));
}

export function matchAnswers(
  fields: InviteeField[],
  answers: ParsedBooking["answers"],
): Result<BookingAnswer[], AppError> {
  const given = new Map(answers.map((a) => [a.fieldId, a.value]));
  if (given.size !== answers.length) return invalid({ answers: "repeated" });
  const known = new Set(fields.map((f) => f.id));
  if (answers.some((a) => !known.has(a.fieldId))) return questionsChanged();
  const matched = fields.map(({ id, label, required }) => ({
    fieldId: id,
    label,
    required,
    value: given.get(id) ?? "",
  }));
  if (matched.some((a) => a.required && a.value === "")) return questionsChanged();
  return ok(
    matched.flatMap(({ fieldId, label, value }) =>
      value === "" ? [] : [{ fieldId, label, value }],
    ),
  );
}
