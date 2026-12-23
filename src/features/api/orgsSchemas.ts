import { z } from "zod";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { orgCreateInput, orgUpdateInput } from "@/features/contacts/schemas";
import { err, ok, type Result } from "@/types/result";
import { firstIssueMessage } from "./request";

const NUL = "\u0000";

export const apiOrgCreateInput = orgCreateInput.strict();

export const apiOrgPatchInput = orgUpdateInput.omit({ id: true }).strict();

export const apiOrgListInput = z.strictObject({
  name: z.string().trim().min(1).max(255),
  start: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

export type OrgListQuery = z.output<typeof apiOrgListInput>;

function invalidQuery(message: string): Result<never, AppError> {
  return err(new AppError(ERROR_IDS.API_QUERY_INVALID, message));
}

export function parseOrgListQuery(params: URLSearchParams): Result<OrgListQuery, AppError> {
  const given = new Map<string, string>();
  for (const [name, value] of params) {
    if (value === "" || value.includes(NUL)) return invalidQuery(`${name}: value is invalid`);
    if (given.has(name)) return invalidQuery(`${name}: given more than once`);
    given.set(name, value);
  }
  const parsed = apiOrgListInput.safeParse(Object.fromEntries(given));
  return parsed.success ? ok(parsed.data) : invalidQuery(firstIssueMessage(parsed.error));
}
