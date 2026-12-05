import { z } from "zod";
import { labelNameArray } from "@/features/labels/labelsSchema";
import { parseImportDate } from "./parseImportDate";

const MAX_LOST_REASON_LEN = 255;
const DONE_VALUES = ["1", "true", "yes", "done"];
const NOT_DONE_VALUES = ["0", "false", "no", ""];
const DEAL_STATUSES = ["open", "won", "lost"] as const;

export const optionalText = z
  .string()
  .trim()
  .transform((v) => (v === "" ? undefined : v))
  .optional();

export const importDate = z.string().transform((v, ctx) => {
  const iso = parseImportDate(v);
  if (iso === null) {
    ctx.addIssue({ code: "custom", message: "must be a valid date" });
    return z.NEVER;
  }
  return iso;
});

export const optionalImportDate = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === "") return undefined;
    const iso = parseImportDate(v);
    if (iso === null) {
      ctx.addIssue({ code: "custom", message: "must be a valid date" });
      return z.NEVER;
    }
    return iso;
  })
  .optional();

export const dealStatus = z
  .string()
  .trim()
  .toLowerCase()
  .transform((v) => (v === "" ? undefined : v))
  .pipe(z.enum(DEAL_STATUSES).optional())
  .optional();

export const lostReason = z
  .string()
  .trim()
  .max(MAX_LOST_REASON_LEN)
  .transform((v) => (v === "" ? undefined : v))
  .optional();

const uniqueLabels = (labels: string[]): string[] => [
  ...new Set(labels.map((label) => label.trim()).filter((label) => label !== "")),
];

export const labelList = z
  .union([
    z.array(z.string()).transform(uniqueLabels),
    z.string().transform((v) => uniqueLabels(v.split(","))),
  ])
  .pipe(labelNameArray)
  .optional();

const doneText = z.string().transform((v, ctx) => {
  const normalized = v.trim().toLowerCase();
  if (DONE_VALUES.includes(normalized)) return true;
  if (NOT_DONE_VALUES.includes(normalized)) return false;
  ctx.addIssue({ code: "custom", message: "must be yes, no, true, false, 1, 0 or done" });
  return z.NEVER;
});

export const doneFlag = z.union([z.boolean(), doneText]).optional();

const DURATION_HHMM = /^(\d+):([0-5]?\d)$/;

const DURATION_MESSAGE = "must be a positive number of minutes or hours:minutes";

export const durationMinutes = z
  .union([z.string(), z.number()])
  .transform((v, ctx) => {
    if (v === "") return null;
    const s = typeof v === "string" ? v.trim() : String(v);
    const match = DURATION_HHMM.exec(s);
    const minutes = match !== null ? Number(match[1]) * 60 + Number(match[2]) : Number(s);
    if (!Number.isInteger(minutes) || minutes <= 0) {
      ctx.addIssue({ code: "custom", message: DURATION_MESSAGE });
      return z.NEVER;
    }
    return minutes;
  })
  .nullable()
  .default(null);

const archiveText = z.string().transform((v, ctx) => {
  const normalized = v.trim().toLowerCase();
  if (DONE_VALUES.includes(normalized)) return true;
  if (NOT_DONE_VALUES.includes(normalized)) return false;
  if (parseImportDate(v) !== null) return true;
  ctx.addIssue({
    code: "custom",
    message: "must be yes, no, true, false, 1, 0, done or a date",
  });
  return z.NEVER;
});

export const archivedFlag = z.union([z.boolean(), archiveText]).optional();

export const pipedriveLinkShape = {
  dealPipedriveId: optionalText,
  leadPipedriveId: optionalText,
  personPipedriveId: optionalText,
  orgPipedriveId: optionalText,
  dealTitle: optionalText,
  leadTitle: optionalText,
  personName: optionalText,
  orgName: optionalText,
};
