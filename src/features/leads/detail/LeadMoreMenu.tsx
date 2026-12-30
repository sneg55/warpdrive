"use client";
import { EllipsisVertical } from "lucide-react";
import type React from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ICON_BUTTON } from "@/constants/formStyles";

export function LeadMoreMenu({ onDelete }: { onDelete: () => void }): React.ReactNode {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label="More lead actions" className={ICON_BUTTON}>
        <EllipsisVertical aria-hidden="true" className="h-4 w-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        <DropdownMenuItem onSelect={onDelete} className="text-destructive">
          Delete lead
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
