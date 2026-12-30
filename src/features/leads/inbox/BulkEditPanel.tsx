"use client";
import type React from "react";
import { useState } from "react";
import { BulkActionBar } from "@/components/data-table/BulkActionBar";
import { BulkOwnerControl } from "@/components/data-table/BulkOwnerControl";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { trpc } from "@/lib/trpc-client";
import type { BulkUpdateLeadsInput } from "../schemas";
import { BULK_OWNER_DESCRIPTION, bulkOwnerTitle } from "./bulkOwnerCopy";
import { LeadDeleteDialog } from "./LeadDeleteDialog";

type Change = BulkUpdateLeadsInput["change"];

export interface BulkEditPanelProps {
  count: number;
  archived: boolean;
  assignableUsers: { id: string; name: string }[];
  onApply: (change: Change) => void;
  onConvert: () => void;
  converting?: boolean;
  applying?: boolean;
  onClear: () => void;
}

const BTN =
  "rounded-md border px-2.5 py-1 text-sm transition-[background-color,scale] duration-150 ease-out hover:bg-accent active:scale-[0.96] motion-reduce:transition-colors";

export function BulkEditPanel({
  count,
  archived,
  assignableUsers,
  onApply,
  onConvert,
  converting = false,
  applying = false,
  onClear,
}: BulkEditPanelProps): React.ReactNode {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const labelNames = (trpc.labels.listByTarget.useQuery({ target: "lead" }).data ?? []).map(
    (l) => l.name,
  );
  return (
    <BulkActionBar count={count} onClear={onClear}>
      {assignableUsers.length > 0 && (
        <BulkOwnerControl
          count={count}
          users={assignableUsers}
          title={bulkOwnerTitle}
          description={BULK_OWNER_DESCRIPTION}
          disabled={applying}
          triggerClassName="w-auto gap-2 py-1"
          onConfirm={(ownerId) => Promise.resolve(onApply({ ownerId }))}
        />
      )}

      <DropdownMenu>
        <DropdownMenuTrigger disabled={applying} className={`${BTN} disabled:opacity-50`}>
          Set label
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-56 min-w-40 overflow-auto">
          {labelNames.map((name) => (
            <DropdownMenuItem key={name} redactLabel onSelect={() => onApply({ labels: [name] })}>
              {name}
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem onSelect={() => onApply({ labels: [] })}>Clear labels</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {!archived && (
        <button
          type="button"
          onClick={onConvert}
          disabled={converting}
          className={`${BTN} disabled:opacity-50`}
        >
          {converting ? "Converting..." : "Convert to deal"}
        </button>
      )}

      <button
        type="button"
        disabled={applying}
        onClick={() => onApply({ archived: !archived })}
        className={`${BTN} disabled:opacity-50`}
      >
        {archived ? "Restore" : "Archive"}
      </button>
      <button
        type="button"
        disabled={applying}
        onClick={() => setConfirmingDelete(true)}
        className="rounded-md border border-destructive/40 px-2.5 py-1 text-sm text-destructive transition-[background-color,scale] duration-150 ease-out hover:bg-destructive/10 active:scale-[0.96] disabled:opacity-50 motion-reduce:transition-colors"
      >
        Delete
      </button>
      <LeadDeleteDialog
        count={count}
        open={confirmingDelete}
        onOpenChange={setConfirmingDelete}
        onConfirm={() => onApply({ deleted: true })}
      />
    </BulkActionBar>
  );
}
