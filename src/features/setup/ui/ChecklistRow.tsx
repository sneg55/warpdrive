import { Circle, CircleCheck, TriangleAlert } from "lucide-react";
import type React from "react";
import { SETUP_STRINGS as S } from "@/constants/setupStrings";

export type ChecklistStatus = "open" | "done" | "partial";

const MARKS = {
  open: { Icon: Circle, tone: "text-muted-foreground", label: S.statusOpen },
  done: { Icon: CircleCheck, tone: "text-success", label: S.statusDone },
  partial: { Icon: TriangleAlert, tone: "text-amber-600", label: S.statusOpen },
} as const;

export function ChecklistRow({
  status,
  label,
  detail,
  actions,
  children,
  className,
}: {
  status: ChecklistStatus;
  label: string;
  detail?: string;
  actions?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}): React.ReactNode {
  const { Icon, tone, label: statusLabel } = MARKS[status];
  return (
    <li className={className}>
      <div className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1">
        <div className="flex items-center gap-3">
          <Icon aria-hidden="true" className={`size-4 shrink-0 ${tone}`} />
          <span className="sr-only">{statusLabel}</span>
          <span className="text-sm font-medium">{label}</span>
        </div>
        {detail !== undefined && <span className="text-sm text-muted-foreground">{detail}</span>}
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">{actions}</div>
      </div>
      {children}
    </li>
  );
}
