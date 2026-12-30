import type React from "react";
import { cn } from "@/lib/utils";
import type { ResolvedLabel } from "./resolveLabels";

export function LabelChip({ name, classes }: ResolvedLabel): React.ReactNode {
  return (
    <span className={cn("rounded-full border px-2 py-0.5 text-xs font-medium", classes)}>
      {name}
    </span>
  );
}
