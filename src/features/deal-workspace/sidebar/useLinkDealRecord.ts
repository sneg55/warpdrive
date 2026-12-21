"use client";
import { ERROR_IDS } from "@/constants/errorIds";
import { useDealActionError } from "@/features/deal-workspace/DealActionErrorProvider";
import { type UpdateResult, updateDealAction } from "@/features/deals/updateAction";
import { readCsrfToken } from "@/utils/csrfCookie";

export function useLinkDealRecord(
  dealId: string,
  expectedUpdatedAt: string,
): (change: { personId: string | null } | { orgId: string | null }) => Promise<UpdateResult> {
  const reportError = useDealActionError();
  return async (change) => {
    const r = await updateDealAction({ dealId, expectedUpdatedAt, ...change }, readCsrfToken());
    if (!r.ok && r.error.id === ERROR_IDS.DEAL_PRECONDITION) reportError(r.error);
    return r;
  };
}
