"use client";
import { EllipsisVertical } from "lucide-react";
import type React from "react";
import { useState } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ICON_BUTTON } from "@/constants/formStyles";
import { LeadDeleteDialog } from "../inbox/LeadDeleteDialog";

export function LeadMoreMenu({ onDelete }: { onDelete: () => void }): React.ReactNode {
  const [confirming, setConfirming] = useState(false);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label="More lead actions" className={ICON_BUTTON}>
        <EllipsisVertical aria-hidden="true" className="h-4 w-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        <DropdownMenuItem onSelect={() => setConfirming(true)} className="text-destructive">
          Delete lead
        </DropdownMenuItem>
      </DropdownMenuContent>
      <LeadDeleteDialog
        count={1}
        open={confirming}
        onOpenChange={setConfirming}
        onConfirm={onDelete}
      />
    </DropdownMenu>
  );
}
