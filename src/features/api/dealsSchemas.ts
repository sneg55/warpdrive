import { z } from "zod";
import { DEAL_STATUS } from "@/constants/dealStatus";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { dealCreateInput, dealUpdateInput } from "@/features/deals/schemas";
import { err, ok, type Result } from "@/types/result";

export const CUSTOM_FIELD_FILTER_PREFIX = "customFields.";

const NUL = "\u0000";

export const apiDealCreateInput = dealCreateInput
  .pick({
    title: true,
    pipelineId: true,
    stageId: true,
    value: true,
    personId: true,
    orgId: true,
    expectedCloseDate: true,
    customFields: true,
  })
  .strict();

export const apiDealPatchInput = dealUpdateInput
  .pick({
    title: true,
    value: true,
    expectedCloseDate: true,
    personId: true,
    orgId: true,
    status: true,
    lostReason: true,
    lostReasonId: true,
    lostReasonName: true,
    customFields: true,
  })
  .extend({
    stageId: z.string().uuid().toLowerCase().optional(),
    pipelineId: z
      .string()
      .uuid()
      .toLowerCase()
      .optional()
      .describe(
        "Moves the deal to another pipeline. Send it together with a stageId of that pipeline.",
      ),
    lostReasonId: z
      .string()
      .uuid()
      .toLowerCase()
      .nullable()
      .optional()
      .describe(dealUpdateInput.shape.lostReasonId.description ?? ""),
  })
  .strict()
  .refine(
    (v) =>
      v.status === "lost" ||
      (v.lostReason === undefined &&
        v.lostReasonId === undefined &&
        v.lostReasonName === undefined),
    "lostReason, lostReasonId and lostReasonName require status lost",
  )
  .refine((v) => v.pipelineId === undefined || v.stageId !== undefined, {
    message: "pipelineId requires a stageId of that pipeline",
  });

export const apiDealListInput = z.strictObject({
  personId: z.string().uuid().optional(),
  orgId: z.string().uuid().optional(),
  status: z.enum(DEAL_STATUS).optional(),
  start: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

export type DealListQuery = z.output<typeof apiDealListInput> & {
  customFields: Record<string, string>;
};

function invalidQuery(message: string): Result<never, AppError> {
  return err(new AppError(ERROR_IDS.API_QUERY_INVALID, message));
}

export function parseDealListQuery(params: URLSearchParams): Result<DealListQuery, AppError> {
  const builtIn = new Map<string, string>();
  const customFields = new Map<string, string>();
  for (const [name, value] of params) {
    const isCustomField = name.startsWith(CUSTOM_FIELD_FILTER_PREFIX);
    const target = isCustomField ? customFields : builtIn;
    const key = isCustomField ? name.slice(CUSTOM_FIELD_FILTER_PREFIX.length) : name;
    if (value === "" || value.includes(NUL)) return invalidQuery(`${name}: value is invalid`);
    if (target.has(key)) return invalidQuery(`${name}: given more than once`);
    target.set(key, value);
  }
  const parsed = apiDealListInput.safeParse(Object.fromEntries(builtIn));
  if (!parsed.success) return invalidQuery("unknown or invalid query parameter");
  return ok({ ...parsed.data, customFields: Object.fromEntries(customFields) });
}
