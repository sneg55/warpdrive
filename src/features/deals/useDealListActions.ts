"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { useActionError } from "@/components/shell/ActionErrorProvider";
import { ERROR_IDS } from "@/constants/errorIds";
import { settleAction } from "@/lib/actionFailure";
import { readCsrfToken } from "@/utils/csrfCookie";
import { archiveDealAction, archiveDealsAction } from "./archiveActions";
import { bulkOwnerAction } from "./bulkOwnerAction";
import { BULK_OWNER_FAILURE, bulkOwnerWarning } from "./bulkOwnerCopy";
import { bulkStageAction } from "./bulkStageAction";
import { DEAL_LIST_QUERY_ROOT } from "./dealListQueryKey";
import type { MoveTarget } from "./PipelineStageForm";
import { ALL_BOARDS_QUERY_KEY } from "./useDealMove";

export interface DealListActions {
  bulkStage: (dealIds: string[], target: MoveTarget) => Promise<boolean>;
  bulkArchive: (dealIds: string[]) => Promise<boolean>;
  bulkOwner: (dealIds: string[], ownerId: string) => Promise<boolean>;
  unarchive: (dealId: string) => Promise<boolean>;
}

export function useDealListActions(): DealListActions {
  const router = useRouter();
  const reportError = useActionError();
  const queryClient = useQueryClient();

  const bulkStage = useCallback(
    async (dealIds: string[], target: MoveTarget): Promise<boolean> => {
      const r = await settleAction(() => bulkStageAction({ dealIds, ...target }, readCsrfToken()));
      if (!r.ok) {
        reportError(r.error);
        return false;
      }
      if (r.rows.some((row) => row.outcome !== "applied")) {
        reportError(ERROR_IDS.DEAL_BULK_STAGE_PARTIAL);
      }
      if (target.toPipelineId !== undefined) {
        void queryClient.invalidateQueries({ queryKey: ALL_BOARDS_QUERY_KEY });
      }
      await queryClient.invalidateQueries({ queryKey: [DEAL_LIST_QUERY_ROOT] });
      router.refresh();
      return true;
    },
    [router, reportError, queryClient],
  );

  const bulkArchive = useCallback(
    async (dealIds: string[]): Promise<boolean> => {
      const r = await settleAction(() => archiveDealsAction(dealIds, true, readCsrfToken()));
      if (!r.ok) {
        reportError(r.error);
        return false;
      }
      if (r.count < dealIds.length) reportError(ERROR_IDS.DEAL_BULK_ARCHIVE_PARTIAL);
      await queryClient.invalidateQueries({ queryKey: [DEAL_LIST_QUERY_ROOT] });
      router.refresh();
      return true;
    },
    [router, reportError, queryClient],
  );

  const bulkOwner = useCallback(
    async (dealIds: string[], ownerId: string): Promise<boolean> => {
      const r = await settleAction(() => bulkOwnerAction({ dealIds, ownerId }, readCsrfToken()));
      if (!r.ok) {
        reportError(r.error, BULK_OWNER_FAILURE);
        return false;
      }
      const warning = bulkOwnerWarning(r.rows);
      if (warning !== null) reportError(warning);
      await queryClient.invalidateQueries({ queryKey: [DEAL_LIST_QUERY_ROOT] });
      router.refresh();
      return warning !== ERROR_IDS.DEAL_BULK_OWNER_NONE;
    },
    [router, reportError, queryClient],
  );

  const unarchive = useCallback(
    async (dealId: string): Promise<boolean> => {
      const r = await settleAction(() =>
        archiveDealAction({ dealId, archived: false }, readCsrfToken()),
      );
      if (!r.ok) {
        reportError(r.error);
        return false;
      }
      await queryClient.invalidateQueries({ queryKey: [DEAL_LIST_QUERY_ROOT] });
      router.refresh();
      return true;
    },
    [router, reportError, queryClient],
  );

  return { bulkStage, bulkArchive, bulkOwner, unarchive };
}
