import { ERROR_IDS } from "@/constants/errorIds";
import { deniedContent } from "@/features/permissions/deniedMessage";
import { asClientError, type ReportedError } from "@/types/reportedError";
import { SAVE_ERROR_MESSAGE } from "./constants";

const MESSAGES: Record<string, string> = {
  E_CONTACT_001: "This record is no longer available.",
  E_CONTACT_008: "That value isn't valid.",
  [ERROR_IDS.AUTH_SESSION_DEAD]: "Your session expired. Please sign in again.",
  [ERROR_IDS.AUTH_CSRF]: "Your session expired. Please refresh and try again.",
};

export function saveErrorMessage(error?: ReportedError): string {
  const client = asClientError(error);
  if (client === undefined) return SAVE_ERROR_MESSAGE;
  if (client.id === ERROR_IDS.PERM_DENIED) return deniedContent(client.denial).body;
  return MESSAGES[client.id] ?? SAVE_ERROR_MESSAGE;
}
