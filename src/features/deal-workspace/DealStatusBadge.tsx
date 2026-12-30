import type React from "react";
import { Badge, type BadgeProps } from "@/components/ui/Badge";
import { DEAL_STATUS_LABELS, type DealStatus } from "@/constants/dealStatus";

const STATUS_VARIANTS: Record<DealStatus, NonNullable<BadgeProps["variant"]>> = {
  open: "secondary",
  won: "success",
  lost: "destructive",
};

export function DealStatusBadge({ status }: { status: DealStatus }): React.ReactNode {
  const label = DEAL_STATUS_LABELS[status];
  return (
    <Badge variant={STATUS_VARIANTS[status]} aria-label={`Deal status: ${label}`}>
      {label}
    </Badge>
  );
}
