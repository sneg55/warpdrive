"use client";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "cmdk";
import type React from "react";
import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/Popover";
import { STRINGS } from "@/constants/strings";
import type { MailLabelRow } from "@/db/schema/mailLabels";
import { trpc } from "@/lib/trpc-client";
import { readCsrfToken } from "@/utils/csrfCookie";
import { MailLabelDeleteDialog } from "./MailLabelDeleteDialog";
import { MailLabelEditForm } from "./MailLabelEditForm";
import { MailLabelOption } from "./MailLabelOption";
import { createMailLabelAction } from "./mailLabelsActions";

const DEFAULT_NEW_LABEL_COLOR = "blue" as const;

interface MailLabelPickerProps {
  value: string[];
  onToggle: (key: string, applied: boolean) => void;
}

export function MailLabelPicker({ value, onToggle }: MailLabelPickerProps): React.ReactNode {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<MailLabelRow | null>(null);
  const [deleting, setDeleting] = useState<MailLabelRow | null>(null);
  const catalog = trpc.mailLabels.list.useQuery().data ?? [];
  const utils = trpc.useUtils();

  const term = search.trim();
  const filtered = catalog.filter((l) => l.name.toLowerCase().includes(term.toLowerCase()));
  const exactMatch = catalog.some((l) => l.name.toLowerCase() === term.toLowerCase());
  const showCreate = term !== "" && !exactMatch;

  async function refreshCatalog(): Promise<void> {
    await utils.mailLabels.list.invalidate();
  }

  function changeOpen(next: boolean): void {
    setOpen(next);
    if (!next) {
      setEditing(null);
      setError(null);
    }
  }

  async function handleCreate(name: string): Promise<void> {
    setError(null);
    const res = await createMailLabelAction(readCsrfToken(), {
      name,
      color: DEFAULT_NEW_LABEL_COLOR,
    });
    if (!res.ok) {
      setError(STRINGS.inbox.errorCreateLabel);
      return;
    }
    await refreshCatalog();
    if (!value.includes(res.value.key)) onToggle(res.value.key, true);
    setSearch("");
  }

  return (
    <>
      <Popover open={open} onOpenChange={changeOpen}>
        <PopoverTrigger className="rounded-full border border-dashed px-2 py-0.5 text-xs text-muted-foreground hover:border-muted-foreground hover:text-foreground">
          {STRINGS.inbox.addLabel}
        </PopoverTrigger>
        <PopoverContent align="start" className="w-56 p-0">
          {editing !== null ? (
            <MailLabelEditForm
              label={editing}
              onSaved={async () => {
                await refreshCatalog();
                setEditing(null);
              }}
              onGone={async () => {
                await refreshCatalog();
                setEditing(null);
                setError(STRINGS.inbox.errorLabelGone);
              }}
              onCancel={() => setEditing(null)}
            />
          ) : (
            <Command shouldFilter={false} aria-label={STRINGS.inbox.addLabel}>
              <CommandInput
                value={search}
                onValueChange={setSearch}
                placeholder={STRINGS.inbox.searchOrCreateLabel}
                className="w-full border-b px-2.5 py-2 text-sm outline-none"
              />
              <CommandList className="max-h-56 overflow-y-auto p-1">
                <CommandGroup>
                  {filtered.map((label) => (
                    <MailLabelOption
                      key={label.key}
                      label={label}
                      applied={value.includes(label.key)}
                      onToggle={() => onToggle(label.key, !value.includes(label.key))}
                      onEdit={() => setEditing(label)}
                      onDelete={() => {
                        changeOpen(false);
                        setDeleting(label);
                      }}
                    />
                  ))}
                  {showCreate && (
                    <CommandItem
                      value={`__create__${term}`}
                      onSelect={() => void handleCreate(term)}
                      className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm text-muted-foreground data-[selected=true]:bg-accent"
                    >
                      {STRINGS.inbox.createLabel(term)}
                    </CommandItem>
                  )}
                </CommandGroup>
              </CommandList>
              {error !== null && <p className="px-2.5 pb-2 text-xs text-destructive">{error}</p>}
            </Command>
          )}
        </PopoverContent>
      </Popover>
      {deleting !== null && (
        <MailLabelDeleteDialog
          label={deleting}
          onDeleted={refreshCatalog}
          onClose={() => setDeleting(null)}
        />
      )}
    </>
  );
}
