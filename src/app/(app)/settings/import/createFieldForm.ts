import { ERROR_IDS } from "@/constants/errorIds";
import { STRINGS } from "@/constants/strings";

const IMP = STRINGS.settings.importer;

export function optionLabelsFromText(text: string): string[] {
  return [
    ...new Set(
      text
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line !== ""),
    ),
  ];
}

export function createFieldErrorMessage(errorId: string): string {
  if (errorId === ERROR_IDS.CF_KEY_EXISTS) return IMP.createFieldExists;
  if (errorId === ERROR_IDS.PERM_DENIED) return IMP.createFieldDenied;
  if (errorId === ERROR_IDS.CF_INPUT_INVALID) return IMP.createFieldInvalid;
  return IMP.createFieldFailed;
}
