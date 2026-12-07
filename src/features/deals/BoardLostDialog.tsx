"use client";
import { useQueryClient } from "@tanstack/react-query";
import type React from "react";
import { DealActionErrorProvider } from "@/features/deal-workspace/DealActionErrorProvider";
import { MarkLostDialog } from "@/features/deal-workspace/MarkLostDialog";
import type { LostReasonPolicy } from "./lostReasonPolicy";
import { BOARD_QUERY_KEY } from "./useDealMove";

export function BoardLostDialog({
  pipelineId,
  dealId,
  policy,
  onClose,
}: {
  pipelineId: string;
  dealId: string;
  policy: LostReasonPolicy;
  onClose: () => void;
}): React.ReactNode {
  const client = useQueryClient();
  return (
    <DealActionErrorProvider>
      <MarkLostDialog
        dealId={dealId}
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        lostReasonOptions={policy.options}
        lostReasonRequired={policy.required}
        onSuccess={() => void client.invalidateQueries({ queryKey: BOARD_QUERY_KEY(pipelineId) })}
      />
    </DealActionErrorProvider>
  );
}
