import { TRPCError } from "@trpc/server";
import { type AppError, ERROR_IDS } from "@/constants/errorIds";
import { extensionErrorDetail } from "@/lib/extensionErrors";
import type { Result } from "@/types/result";

const NOT_FOUND_IDS = new Set<string>([
  ERROR_IDS.CONTACT_NOT_FOUND,
  ERROR_IDS.DEAL_NOT_FOUND,
  ERROR_IDS.PIPELINE_NOT_FOUND,
  ERROR_IDS.NOTE_NOT_FOUND,
  ERROR_IDS.ACTIVITY_NOT_FOUND,
  ERROR_IDS.USER_NOT_FOUND,
  ERROR_IDS.CF_DEF_NOT_FOUND,
  ERROR_IDS.IMPORT_BATCH_NOT_FOUND,
  ERROR_IDS.GMAIL_THREAD_NOT_FOUND,
  ERROR_IDS.GMAIL_MESSAGE_NOT_FOUND,
  ERROR_IDS.INTERCOM_CONVERSATION_DENIED,
  ERROR_IDS.X_ACCOUNT_NOT_FOUND,
]);

const FORBIDDEN_IDS = new Set<string>([
  ERROR_IDS.PERM_DENIED,
  ERROR_IDS.PERM_SELF_ESCALATION,
  ERROR_IDS.PERM_GROUP_REQUIRED,
  ERROR_IDS.CONTACT_MERGE_FORBIDDEN,
]);

const BAD_REQUEST_IDS = new Set<string>([
  ERROR_IDS.DEAL_PRECONDITION,
  ERROR_IDS.DEAL_STAGE_MISMATCH,
  ERROR_IDS.DEAL_LOST_REASON_REQUIRED,
  ERROR_IDS.DEAL_LOST_REASON_INVALID,
  ERROR_IDS.DEAL_LOST_REASON_MISSING,
  ERROR_IDS.CF_VALUE_INVALID,
  ERROR_IDS.CONTACT_ADDRESS_INVALID,
  ERROR_IDS.CONTACT_MERGE_SAME,
  ERROR_IDS.IMPORT_ROW_GONE,
  ERROR_IDS.IMPORT_MAPPING_MISSING,
  ERROR_IDS.IMPORT_COLUMN_UNKNOWN,
  ERROR_IDS.GMAIL_SEND_INPUT_INVALID,
  ERROR_IDS.GMAIL_AUTHORING_INPUT_INVALID,
  ERROR_IDS.FILE_PRESIGN_INVALID,
  ERROR_IDS.FILE_METADATA_MISMATCH,
  ERROR_IDS.ENRICH_ORG_NO_DOMAIN,
  ERROR_IDS.ENRICH_NO_SEARCH_PROVIDER,
  ERROR_IDS.X_INPUT_INVALID,
]);

export async function unwrap<T>(result: Promise<Result<T, AppError>>): Promise<T> {
  const r = await result;
  if (r.ok) return r.value;
  const id = r.error.id;
  if (NOT_FOUND_IDS.has(id)) {
    throw new TRPCError({ code: "NOT_FOUND", message: id, cause: r.error });
  }
  if (FORBIDDEN_IDS.has(id)) {
    throw new TRPCError({ code: "FORBIDDEN", message: id, cause: r.error });
  }
  if (BAD_REQUEST_IDS.has(id)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: id, cause: r.error });
  }
  const code = extensionErrorDetail(id)?.code ?? "INTERNAL_SERVER_ERROR";
  throw new TRPCError({ code, message: id, cause: r.error });
}
