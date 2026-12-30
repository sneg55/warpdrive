"use client";

import { useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { type AssignableUser, BulkOwnerControl } from "@/components/data-table/BulkOwnerControl";
import { Button } from "@/components/ui/Button";
import { BULK_ARCHIVE_DESCRIPTION, bulkArchiveTitle } from "./bulkArchiveCopy";
import { BULK_MOVE_DESCRIPTION, bulkMoveTitle } from "./bulkMoveCopy";
import { BULK_OWNER_DESCRIPTION, bulkOwnerTitle } from "./bulkOwnerCopy";
import { MoveDealDialog } from "./MoveDealDialog";
import type { MoveTarget, PipelineOption } from "./PipelineStageForm";

interface DealListBulkBarProps {
  count: number;
  pipelineId: string;
  pipelines: PipelineOption[];
  onConfirmStage: (target: MoveTarget) => Promise<void>;
  onConfirmArchive?: () => Promise<void>;
  assignableUsers: readonly AssignableUser[];
  onConfirmOwner: (ownerId: string) => Promise<void>;
}

export function DealListBulkBar(props: DealListBulkBarProps): React.ReactNode {
  const { count, pipelineId, pipelines, onConfirmStage, onConfirmArchive } = props;
  const { assignableUsers, onConfirmOwner } = props;
  const [picking, setPicking] = useState(false);
  const [archivePending, setArchivePending] = useState(false);
  const [archiving, setArchiving] = useState(false);

  return (
    <>
      <div
        role="toolbar"
        aria-label="Bulk actions"
        className="flex items-center gap-3 border-b bg-accent px-4 py-2"
      >
        <span className="shrink-0 text-sm font-medium tabular-nums text-accent-foreground">
          {count} selected
        </span>
        <Button variant="outline" size="sm" onClick={() => setPicking(true)}>
          Move to...
        </Button>
        {assignableUsers.length > 0 ? (
          <BulkOwnerControl
            count={count}
            users={assignableUsers}
            title={bulkOwnerTitle}
            description={BULK_OWNER_DESCRIPTION}
            onConfirm={onConfirmOwner}
          />
        ) : null}
        {onConfirmArchive ? (
          <Button
            variant="outline"
            size="sm"
            disabled={archiving}
            onClick={() => setArchivePending(true)}
          >
            Archive
          </Button>
        ) : null}
      </div>

      {picking && (
        <MoveDealDialog
          title={bulkMoveTitle(count)}
          description={BULK_MOVE_DESCRIPTION}
          saveLabel="Move deals"
          pipelines={pipelines}
          pipelineId={pipelineId}
          onPick={(target) => {
            setPicking(false);
            void onConfirmStage(target);
          }}
          onClose={() => setPicking(false)}
        />
      )}

      {archivePending && onConfirmArchive ? (
        <ConfirmDialog
          open
          onOpenChange={(next) => {
            if (!next) setArchivePending(false);
          }}
          title={bulkArchiveTitle(count)}
          description={BULK_ARCHIVE_DESCRIPTION}
          confirmLabel="Archive deals"
          onConfirm={() => {
            setArchivePending(false);
            setArchiving(true);
            void onConfirmArchive().finally(() => setArchiving(false));
          }}
        />
      ) : null}
    </>
  );
}
