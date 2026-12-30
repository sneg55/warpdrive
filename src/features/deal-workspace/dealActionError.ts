import { ERROR_IDS } from "@/constants/errorIds";
import { MOVE_TARGET_ERRORS } from "@/constants/moveTargetErrors";
import { LABELS_PER_ENTITY_MAX } from "@/features/labels/labelsSchema";
import { deniedContent } from "@/features/permissions/deniedMessage";
import { extensionErrorText } from "@/lib/extensionErrors";
import { asClientError, type ReportedError } from "@/types/reportedError";

export interface DealActionErrorContent {
  title: string;
  body: string;
}

const GENERIC: DealActionErrorContent = {
  title: "Couldn't save your change",
  body: "Something went wrong. Please refresh and try again.",
};

const CONTENT: Record<string, DealActionErrorContent> = {
  ...MOVE_TARGET_ERRORS,
  [ERROR_IDS.DEAL_PRECONDITION]: {
    title: "This deal changed elsewhere",
    body: "This deal changed while you were editing. We've reloaded it, please try your change again.",
  },
  [ERROR_IDS.DEAL_CONVERT_ARCHIVED]: {
    title: "This deal is archived",
    body: "Archived deals can't be converted to a lead. If it was already converted, its lead is under Leads. Otherwise, unarchive it from the Archive view of its pipeline, then try again.",
  },
  [ERROR_IDS.DEAL_NOT_FOUND]: {
    title: "Deal not available",
    body: "This deal is no longer available to you. It may have been deleted or its visibility changed.",
  },
  [ERROR_IDS.DEAL_MERGE_LABEL_LIMIT]: {
    title: "Too many labels",
    body: `A deal can have up to ${LABELS_PER_ENTITY_MAX} labels, and these two have more between them. Remove some, then merge again.`,
  },
  [ERROR_IDS.DEAL_LOST_REASON_MISSING]: {
    title: "A lost reason is required",
    body: "Your workspace requires a lost reason. Pick a lost reason from the list to mark this deal as lost.",
  },
  [ERROR_IDS.DEAL_LOST_REASON_INVALID]: {
    title: "Lost reason not available",
    body: "That lost reason is no longer available. Refresh the page and pick another one.",
  },
  [ERROR_IDS.AUTH_SESSION_DEAD]: {
    title: "Your session expired",
    body: "Please sign in again to continue.",
  },
  [ERROR_IDS.AUTH_CSRF]: {
    title: "Your session expired",
    body: "Please refresh the page and try again.",
  },
};

export function dealActionErrorContent(error?: ReportedError): DealActionErrorContent {
  const client = asClientError(error);
  if (client === undefined) return GENERIC;
  if (client.id === ERROR_IDS.PERM_DENIED) return deniedContent(client.denial);
  return CONTENT[client.id] ?? extensionErrorText(client.id) ?? GENERIC;
}
