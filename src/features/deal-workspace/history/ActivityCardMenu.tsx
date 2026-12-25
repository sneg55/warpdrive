"use client";
import { Ellipsis } from "lucide-react";
import type React from "react";
import { useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function ActivityCardMenu({
  done,
  busy,
  consequence,
  onEdit,
  onToggle,
  onDelete,
}: {
  done: boolean;
  busy: boolean;
  consequence: string | null;
  onEdit?: () => void;
  onToggle: () => void;
  onDelete: () => void;
}): React.ReactNode {
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="More actions"
        className="relative rounded p-1 text-muted-foreground after:absolute after:-inset-2 after:content-[''] hover:bg-accent hover:text-foreground"
      >
        <Ellipsis aria-hidden="true" className="h-4 w-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" aria-label="More actions" className="min-w-40">
        {onEdit !== undefined && (
          <DropdownMenuItem onSelect={() => onEdit()}>Edit</DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={onToggle}>{done ? "Reopen" : "Mark as done"}</DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => setConfirmingDelete(true)}
          className="text-destructive focus:text-destructive"
        >
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>

      <ConfirmDialog
        open={confirmingDelete}
        onOpenChange={setConfirmingDelete}
        title="Delete activity?"
        description={[consequence, "This cannot be undone."].filter(Boolean).join(" ")}
        confirmLabel="Delete"
        destructive
        pending={busy}
        onConfirm={onDelete}
      />
    </DropdownMenu>
  );
}
