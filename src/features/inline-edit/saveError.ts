import { ERROR_IDS } from "@/constants/errorIds";
import { deniedContent } from "@/features/permissions/deniedMessage";
import { extensionErrorText } from "@/lib/extensionErrors";
import { asClientError, type ReportedError } from "@/types/reportedError";
import { SAVE_ERROR_MESSAGE } from "./constants";

const MESSAGES: Record<string, string> = {
  [ERROR_IDS.CONTACT_NOT_FOUND]: "This record is no longer available.",
  [ERROR_IDS.CONTACT_UPDATE_INPUT_INVALID]: "That value isn't valid.",
  [ERROR_IDS.AUTH_SESSION_DEAD]: "Your session expired. Please sign in again.",
  [ERROR_IDS.AUTH_CSRF]: "Your session expired. Please refresh and try again.",
};

export function saveErrorMessage(error?: ReportedError): string {
  const client = asClientError(error);
  if (client === undefined) return SAVE_ERROR_MESSAGE;
  if (client.id === ERROR_IDS.PERM_DENIED) return deniedContent(client.denial).body;
  return MESSAGES[client.id] ?? extensionErrorText(client.id)?.body ?? SAVE_ERROR_MESSAGE;
}
