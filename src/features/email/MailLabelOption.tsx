"use client";
import { CommandItem } from "cmdk";
import { Check, Pencil, Trash2 } from "lucide-react";
import type React from "react";
import { LABEL_DOT_CLASSES } from "@/constants/labelColors";
import { STRINGS } from "@/constants/strings";
import type { MailLabelRow } from "@/db/schema/mailLabels";

const ICON_BUTTON =
  "rounded p-1 text-muted-foreground opacity-0 hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring group-hover:opacity-100";

interface MailLabelOptionProps {
  label: Pick<MailLabelRow, "key" | "name" | "color">;
  applied: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

function RowButton({
  name,
  onClick,
  children,
}: {
  name: string;
  onClick: () => void;
  children: React.ReactNode;
}): React.ReactNode {
  return (
    <button
      type="button"
      aria-label={name}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.stopPropagation();
      }}
      className={ICON_BUTTON}
    >
      {children}
    </button>
  );
}

export function MailLabelOption({
  label,
  applied,
  onToggle,
  onEdit,
  onDelete,
}: MailLabelOptionProps): React.ReactNode {
  return (
    <div className="group flex items-center rounded has-data-[selected=true]:bg-accent hover:bg-accent">
      <CommandItem
        value={label.key}
        onSelect={onToggle}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-2 py-1.5 text-sm"
      >
        <span
          aria-hidden="true"
          className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${LABEL_DOT_CLASSES[label.color]}`}
        />
        <span className="truncate">{label.name}</span>
        {applied && <Check aria-hidden="true" className="ml-auto h-4 w-4 shrink-0" />}
      </CommandItem>
      <RowButton name={STRINGS.inbox.editLabel(label.name)} onClick={onEdit}>
        <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
      </RowButton>
      <RowButton name={STRINGS.inbox.deleteLabel(label.name)} onClick={onDelete}>
        <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
      </RowButton>
    </div>
  );
}
