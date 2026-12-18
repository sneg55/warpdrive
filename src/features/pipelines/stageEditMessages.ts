import { ERROR_IDS } from "@/constants/errorIds";
import { deniedContent } from "@/features/permissions/deniedMessage";
import { asClientError, type ReportedError } from "@/types/reportedError";

export const STAGE_EDIT_ERROR_MESSAGE: Record<string, string> = {
  [ERROR_IDS.STAGE_HAS_DEALS]:
    "It still holds deals. Reload the page to see them and choose where to move them.",
  [ERROR_IDS.STAGE_LAST_ONE]: "A pipeline must keep at least one stage.",
  [ERROR_IDS.STAGE_MOVE_TARGET_INVALID]:
    "The stage its deals were going to no longer exists. Reload the page and try again.",
  [ERROR_IDS.AUTH_CSRF]: "Your session expired. Reload the page and try again.",
  [ERROR_IDS.UI_ACTION_UNCONFIRMED]:
    "The save did not reach the server, so some changes may not have been applied. Reload the page and try again.",
};

export const STAGE_DELETE_FAILURE_REASON: Record<string, string> = {
  [ERROR_IDS.STAGE_NOT_FOUND]: "It was already deleted. Reload the page to see the current stages.",
};

export function stageEditMessage(error: ReportedError): string {
  const { id, denial } = asClientError(error) ?? { id: "", denial: undefined };
  if (id === ERROR_IDS.PERM_DENIED) return deniedContent(denial).body;
  return STAGE_EDIT_ERROR_MESSAGE[id] ?? id;
}
