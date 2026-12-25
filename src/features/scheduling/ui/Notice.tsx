import type React from "react";
import { cn } from "@/lib/utils";

export const WARNING_TONE = "border border-warning/40 bg-warning/10";

const TONES = {
  plain: "border-border bg-card",
  warning: WARNING_TONE,
  error: "border-destructive/40 bg-destructive/10",
} as const;

export function Notice({
  tone,
  role,
  id,
  action,
  children,
}: {
  tone: keyof typeof TONES;
  role?: "alert" | "status";
  id?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}): React.ReactNode {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-4 rounded-md border px-4 py-3 text-sm",
        TONES[tone],
      )}
    >
      <div id={id} role={role} className="min-w-0 space-y-1 text-pretty">
        {children}
      </div>
      {action !== undefined && <div className="shrink-0">{action}</div>}
    </div>
  );
}
