import { ERROR_IDS } from "@/constants/errorIds";
import { STRINGS } from "@/constants/strings";
import { deniedContent } from "@/features/permissions/deniedMessage";
import { asClientError, type ReportedError } from "@/types/reportedError";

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

export function createFieldErrorMessage(error: ReportedError): string {
  const { id: errorId, denial } = asClientError(error) ?? { id: "", denial: undefined };
  if (errorId === ERROR_IDS.CF_KEY_EXISTS) return IMP.createFieldExists;
  if (errorId === ERROR_IDS.PERM_DENIED) {
    return denial === undefined ? IMP.createFieldDenied : deniedContent(denial).body;
  }
  if (errorId === ERROR_IDS.CF_INPUT_INVALID) return IMP.createFieldInvalid;
  return IMP.createFieldFailed;
}
