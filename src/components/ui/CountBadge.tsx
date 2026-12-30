import type React from "react";
import { cn } from "@/lib/utils";

export function CountBadge({ className, ...props }: React.ComponentProps<"span">): React.ReactNode {
  return (
    <span
      className={cn(
        "flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-xs font-medium tabular-nums text-white",
        className,
      )}
      {...props}
    />
  );
}
