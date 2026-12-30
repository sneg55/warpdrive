"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import type React from "react";
import { useState } from "react";
import { changeStageAction } from "@/features/deal-workspace/actions";
import { useDealActionError } from "@/features/deal-workspace/DealActionErrorProvider";
import { type MoveTarget, PipelineStageForm } from "@/features/deals/PipelineStageForm";
import { ALL_BOARDS_QUERY_KEY } from "@/features/deals/useDealMove";
import { settleAction } from "@/lib/actionFailure";
import { trpc } from "@/lib/trpc-client";
import { readCsrfToken } from "@/utils/csrfCookie";

export interface DealPlace {
  dealId: string;
  expectedUpdatedAt: string;
  pipelineId: string;
  stageId: string;
}

export function MoveDealPanel({
  place,
  onClose,
}: {
  place: DealPlace;
  onClose: () => void;
}): React.ReactNode {
  const { dealId, expectedUpdatedAt, pipelineId, stageId } = place;
  const router = useRouter();
  const queryClient = useQueryClient();
  const utils = trpc.useUtils();
  const reportError = useDealActionError();
  const pipelines = trpc.pipeline.list.useQuery();
  const [pending, setPending] = useState(false);

  async function save(target: MoveTarget): Promise<void> {
    setPending(true);
    const r = await settleAction(() =>
      changeStageAction({ dealId, expectedUpdatedAt, ...target }, readCsrfToken()),
    );
    setPending(false);
    onClose();
    if (!r.ok) {
      reportError(r.error);
      return;
    }
    void utils.collaboration.listChangeLog.invalidate({ entityType: "deal", entityId: dealId });
    void queryClient.invalidateQueries({ queryKey: ALL_BOARDS_QUERY_KEY });
    router.refresh();
  }

  if (pipelines.isError) {
    return (
      <p role="alert" className="text-sm text-destructive">
        Couldn't load the pipelines. Close this and try again.
      </p>
    );
  }
  if (pipelines.data === undefined) {
    return <p className="text-sm text-muted-foreground">Loading pipelines...</p>;
  }
  return (
    <PipelineStageForm
      pipelines={pipelines.data}
      current={{ pipelineId, stageId }}
      saveLabel="Save"
      pending={pending}
      onSave={(target) => void save(target)}
      onCancel={onClose}
    />
  );
}
