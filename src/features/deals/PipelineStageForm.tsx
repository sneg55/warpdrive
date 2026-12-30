"use client";
import type React from "react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select, type SelectOption } from "@/components/ui/Select";
import { StageChevron } from "./StageChevron";

interface StageOption {
  id: string;
  name: string;
}

export interface PipelineOption {
  id: string;
  name: string;
  stages: StageOption[];
}

export interface MoveTarget {
  toStageId: string;
  toPipelineId?: string;
}

interface Place {
  pipelineId: string;
  stageId: string;
}

interface PipelineStageFormProps {
  pipelines: PipelineOption[];
  current: Place;
  saveLabel: string;
  pending?: boolean;
  onSave: (target: MoveTarget) => void;
  onCancel: () => void;
}

export function PipelineStageForm({
  pipelines,
  current,
  saveLabel,
  pending = false,
  onSave,
  onCancel,
}: PipelineStageFormProps): React.ReactNode {
  const [picked, setPicked] = useState<Place>(current);
  const pipeline = pipelines.find((p) => p.id === picked.pipelineId);
  const stages = pipeline?.stages ?? [];
  const stage = stages.find((s) => s.id === picked.stageId);
  const leavesPipeline = picked.pipelineId !== current.pipelineId;
  const unchanged = !leavesPipeline && picked.stageId === current.stageId;

  function pickPipeline(pipelineId: string): void {
    if (pipelineId === current.pipelineId) {
      setPicked(current);
      return;
    }
    const target = pipelines.find((p) => p.id === pipelineId);
    setPicked({ pipelineId, stageId: target?.stages[0]?.id ?? "" });
  }

  function save(): void {
    const { pipelineId: toPipelineId, stageId: toStageId } = picked;
    onSave(leavesPipeline ? { toPipelineId, toStageId } : { toStageId });
  }

  return (
    <div className="flex flex-col gap-3 text-sm">
      <div>
        <span className="mb-1 block font-medium">Pipeline</span>
        <Select
          ariaLabel="Pipeline"
          value={picked.pipelineId}
          onChange={pickPipeline}
          options={pipelines.map<SelectOption>((p) => ({ value: p.id, label: p.name }))}
        />
      </div>
      <div>
        <span className="mb-1 block font-medium">Pipeline stage</span>
        <StageChevron
          stages={stages}
          selectedId={picked.stageId}
          onSelect={(stageId) => setPicked({ ...picked, stageId })}
        />
      </div>
      {pipeline !== undefined && stage !== undefined && !unchanged && (
        <p className="break-words text-muted-foreground">
          Moves to{" "}
          <output aria-label="Moves to" className="font-medium text-foreground">
            {pipeline.name} &rsaquo; {stage.name}
          </output>
        </p>
      )}
      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="outline" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={pending || unchanged || picked.stageId === ""}
          onClick={save}
        >
          {saveLabel}
        </Button>
      </div>
    </div>
  );
}
