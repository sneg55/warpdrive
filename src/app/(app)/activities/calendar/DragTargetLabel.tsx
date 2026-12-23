import { createContext, useContext } from "react";
import { cn } from "@/lib/utils";

export const DragTargetContext = createContext("");

export function DragTargetLabel({ className }: { className: string }): React.ReactNode {
  const label = useContext(DragTargetContext);
  if (label === "") return null;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute right-0 whitespace-nowrap rounded border border-border bg-popover px-1 text-[11px] text-popover-foreground tabular-nums shadow-sm",
        className,
      )}
    >
      {label}
    </span>
  );
}
