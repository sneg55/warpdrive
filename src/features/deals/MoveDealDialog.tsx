"use client";
import type React from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { type MoveTarget, type PipelineOption, PipelineStageForm } from "./PipelineStageForm";

interface MoveDealDialogProps {
  title: string;
  description: string;
  saveLabel: string;
  pipelines: PipelineOption[];
  pipelineId: string;
  stageId?: string;
  onPick: (target: MoveTarget) => void;
  onClose: () => void;
}

export function MoveDealDialog(props: MoveDealDialogProps): React.ReactNode {
  const { title, description, saveLabel, pipelines, pipelineId, stageId = "" } = props;
  const { onPick, onClose } = props;

  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <PipelineStageForm
          pipelines={pipelines}
          current={{ pipelineId, stageId }}
          saveLabel={saveLabel}
          onSave={onPick}
          onCancel={onClose}
        />
      </DialogContent>
    </Dialog>
  );
}
