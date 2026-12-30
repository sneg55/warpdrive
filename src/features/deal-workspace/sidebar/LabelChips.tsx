import type React from "react";
import { LabelChip } from "@/features/labels/LabelChip";

export interface ResolvedLabelChip {
  name: string;
  classes: string;
}

export function LabelChips({ labels }: { labels: ResolvedLabelChip[] }): React.ReactNode {
  if (labels.length === 0) return "-";
  return (
    <span className="flex flex-wrap justify-end gap-1">
      {labels.map((label) => (
        <LabelChip key={label.name} {...label} />
      ))}
    </span>
  );
}
