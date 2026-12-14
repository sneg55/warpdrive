import { ERROR_IDS } from "@/constants/errorIds";
import { deniedContent } from "@/features/permissions/deniedMessage";
import type { ActionResult } from "@/types/actionResult";

export interface BulkDeleteOutcome {
  id: string;
  result: ActionResult<unknown>;
}

export function failedIds(outcomes: BulkDeleteOutcome[]): string[] {
  return outcomes.filter((o) => !o.result.ok).map((o) => o.id);
}

export function bulkDeleteNotice(base: string, outcomes: BulkDeleteOutcome[]): string {
  for (const { result } of outcomes) {
    if (!result.ok && result.error.id === ERROR_IDS.PERM_DENIED) {
      return `${base} ${deniedContent(result.error.denial).body}`;
    }
  }
  return `${base} Please try again.`;
}
