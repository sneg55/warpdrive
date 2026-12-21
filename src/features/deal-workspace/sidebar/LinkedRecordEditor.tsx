"use client";
import Link from "next/link";
import type React from "react";
import { useRef, useState } from "react";
import { EntityCombobox } from "@/features/entity-create/EntityCombobox";
import { SAVE_ERROR_MESSAGE } from "@/features/inline-edit/constants";
import { InlineEditFooter } from "@/features/inline-edit/InlineEditFooter";
import { InlineFieldShell } from "@/features/inline-edit/InlineFieldShell";

export interface LinkedRef {
  id: string;
  name: string;
}

export type LinkOutcome = { ok: true } | { ok: false; message: string };
export type CreateOutcome = { ok: true; id: string } | { ok: false; message: string };

export interface LinkedRecordText {
  label: string;
  hidden: string;
  loading: string;
  emptyPrompt: string;
  placeholder: string;
  createLabel: (name: string) => string;
  similarWarning: string;
}

type Draft =
  | { kind: "unchanged" }
  | { kind: "existing"; id: string }
  | { kind: "new"; name: string }
  | { kind: "clear" };

function focusFirstInput(container: HTMLElement | null): void {
  const input = container?.querySelector("input");
  input?.focus({ preventScroll: true });
  input?.select();
}

export function LinkedRecordEditor({
  text,
  current,
  hrefFor,
  options,
  defaultOptions,
  create,
  link,
  onSaved,
  onEdit,
  loadError = null,
  prefillCurrent = false,
  openOnEdit = false,
  currentHidden = false,
  canEdit = true,
}: {
  text: LinkedRecordText;
  current: LinkedRef | null;
  hrefFor: (id: string) => string;
  options: LinkedRef[] | undefined;
  defaultOptions?: LinkedRef[];
  create: (name: string) => Promise<CreateOutcome>;
  link: (id: string | null) => Promise<LinkOutcome>;
  onSaved: () => void;
  onEdit?: () => void;
  loadError?: string | null;
  prefillCurrent?: boolean;
  openOnEdit?: boolean;
  currentHidden?: boolean;
  canEdit?: boolean;
}): React.ReactNode {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Draft>({ kind: "unchanged" });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const createdRef = useRef<LinkedRef | null>(null);

  function start(): void {
    setDraft({ kind: "unchanged" });
    setError(null);
    setEditing(true);
    onEdit?.();
  }

  const dirty =
    (draft.kind === "existing" && draft.id !== (current?.id ?? null)) ||
    (draft.kind === "new" && draft.name.trim() !== "") ||
    (draft.kind === "clear" && current !== null);

  async function commit(): Promise<LinkOutcome> {
    if (draft.kind === "unchanged") return { ok: true };
    if (draft.kind === "clear") return link(null);
    if (draft.kind === "existing") return link(draft.id);
    const name = draft.name.trim();
    if (createdRef.current?.name !== name) {
      const created = await create(name);
      if (!created.ok) return created;
      createdRef.current = { id: created.id, name };
    }
    const linked = await link(createdRef.current.id);
    if (linked.ok) return linked;
    return { ok: false, message: `${name} was created but not linked. ${linked.message}` };
  }

  async function save(): Promise<void> {
    if (!dirty || pending) return;
    setPending(true);
    setError(null);
    try {
      const outcome = await commit();
      if (outcome.ok) {
        createdRef.current = null;
        setEditing(false);
        onSaved();
      } else {
        setError(outcome.message);
      }
    } catch {
      setError(SAVE_ERROR_MESSAGE);
    } finally {
      setPending(false);
    }
  }

  const value =
    current !== null ? (
      <Link href={hrefFor(current.id)} className="font-semibold text-primary hover:underline">
        {current.name}
      </Link>
    ) : currentHidden ? (
      <span className="text-muted-foreground">{text.hidden}</span>
    ) : null;
  if (!canEdit) return value ?? "-";

  return (
    <InlineFieldShell
      label={text.label}
      editing={editing}
      onStartEdit={start}
      value={value}
      emptyPrompt={text.emptyPrompt}
    >
      <div>
        {loadError !== null ? (
          <p role="alert" className="text-sm text-destructive">
            {loadError}
          </p>
        ) : options === undefined ? (
          <p className="text-sm text-muted-foreground">{text.loading}</p>
        ) : (
          <fieldset ref={focusFirstInput} disabled={pending} className="min-w-0">
            <EntityCombobox
              label={text.label}
              hideLabel
              defaultOpen={openOnEdit}
              defaultOptions={defaultOptions}
              options={options}
              initialValue={prefillCurrent && current !== null ? current : undefined}
              placeholder={text.placeholder}
              createLabel={text.createLabel}
              similarWarning={text.similarWarning}
              onSelectExisting={(id) => setDraft({ kind: "existing", id })}
              onCreateNew={(name) => setDraft({ kind: "new", name })}
              onClear={() => setDraft({ kind: "clear" })}
            />
          </fieldset>
        )}
        {error !== null && (
          <p role="alert" className="mt-1 text-xs text-destructive">
            {error}
          </p>
        )}
        <InlineEditFooter
          onCancel={() => setEditing(false)}
          onSave={() => void save()}
          saveDisabled={!dirty}
          pending={pending}
        />
      </div>
    </InlineFieldShell>
  );
}
