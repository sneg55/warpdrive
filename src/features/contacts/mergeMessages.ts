import { ERROR_IDS } from "@/constants/errorIds";
import { STRINGS } from "@/constants/strings";
import { LABELS_PER_ENTITY_MAX } from "@/features/labels/labelsSchema";

export function mergeKeepsText(kind: "org" | "person"): string {
  return kind === "org" ? STRINGS.contacts.mergeKeepsOrg : STRINGS.contacts.mergeKeepsPerson;
}

export function mergeFailureText(errorId: string): string {
  if (errorId === ERROR_IDS.CONTACT_MERGE_LABEL_LIMIT) {
    return STRINGS.contacts.mergeLabelLimit(LABELS_PER_ENTITY_MAX);
  }
  return STRINGS.contacts.mergeFailed(errorId);
}
