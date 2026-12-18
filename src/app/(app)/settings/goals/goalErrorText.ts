import { ERROR_IDS } from "@/constants/errorIds";
import { SETTINGS_STRINGS } from "@/constants/settingsStrings";
import { deniedContent } from "@/features/permissions/deniedMessage";
import type { ClientError } from "@/types/actionResult";

const S = SETTINGS_STRINGS;

export function goalErrorText(error: ClientError | undefined): string {
  if (error?.id === ERROR_IDS.PERM_DENIED) return deniedContent(error.denial).body;
  return error?.id === ERROR_IDS.GOAL_INVALID ? S.goalInvalid : S.goalSaveFailed;
}
