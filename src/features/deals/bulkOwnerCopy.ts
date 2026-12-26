import { ERROR_IDS } from "@/constants/errorIds";
import type { ActionFailureCopy } from "@/lib/actionFailure";
import type { BulkOwnerRow } from "./bulkChangeOwner";

export const BULK_OWNER_DESCRIPTION =
  "Only the owner changes. You may lose sight of deals that only their owner can see. There is no undo, so changing them back is another owner change.";

export function bulkOwnerTitle(count: number, ownerName: string): string {
  const unit = count === 1 ? "deal" : "deals";
  return `Change the owner of ${count} ${unit} to ${ownerName}?`;
}

export const BULK_OWNER_FAILURE: ActionFailureCopy = {
  failed: "No deal changed owner.",
  retry: "change the owner",
  unconfirmed: "the owner was changed",
  check: "Check the list before trying again.",
  byErrorId: {
    [ERROR_IDS.USER_NOT_FOUND]:
      "The new owner's account is no longer active, so no deal changed owner.",
  },
};

type BulkOwnerWarning =
  | typeof ERROR_IDS.DEAL_BULK_OWNER_PARTIAL
  | typeof ERROR_IDS.DEAL_BULK_OWNER_NONE;

export function bulkOwnerWarning(rows: readonly BulkOwnerRow[]): BulkOwnerWarning | null {
  const settled = rows.filter((r) => r.outcome === "changed" || r.outcome === "unchanged").length;
  if (settled === rows.length) return null;
  return settled === 0 ? ERROR_IDS.DEAL_BULK_OWNER_NONE : ERROR_IDS.DEAL_BULK_OWNER_PARTIAL;
}
