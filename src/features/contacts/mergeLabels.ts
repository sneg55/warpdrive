import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { LABELS_PER_ENTITY_MAX } from "@/features/labels/labelsSchema";
import { err, ok, type Result } from "@/types/result";

export function combineLabels(kept: string[], merged: string[]): string[] {
  const names = new Set(kept.map((name) => name.toLowerCase()));
  return [...kept, ...merged.filter((name) => !names.has(name.toLowerCase()))];
}

type LabelLimitErrorId =
  | typeof ERROR_IDS.CONTACT_MERGE_LABEL_LIMIT
  | typeof ERROR_IDS.DEAL_MERGE_LABEL_LIMIT;

export function checkCombinedLabelLimit(
  kept: string[],
  merged: string[],
  errorId: LabelLimitErrorId = ERROR_IDS.CONTACT_MERGE_LABEL_LIMIT,
): Result<true, AppError> {
  const count = combineLabels(kept, merged).length;
  if (count <= LABELS_PER_ENTITY_MAX) return ok(true);
  return err(
    new AppError(errorId, "too many labels", {
      count,
      max: LABELS_PER_ENTITY_MAX,
    }),
  );
}
