import type React from "react";
import { Badge } from "@/components/ui/Badge";
import { ARCHIVED_LABEL } from "@/constants/archivedLabel";

export function ArchivedBadge({ className }: { className?: string }): React.ReactNode {
  return (
    <Badge variant="attention" className={className}>
      {ARCHIVED_LABEL}
    </Badge>
  );
}
