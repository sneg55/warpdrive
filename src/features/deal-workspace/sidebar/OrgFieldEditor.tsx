"use client";
import Link from "next/link";
import type React from "react";
import { useState } from "react";
import { createOrgAction } from "@/features/contacts/actions";
import { EntityCombobox } from "@/features/entity-create/EntityCombobox";
import { InlineEditFooter } from "@/features/inline-edit/InlineEditFooter";
import { InlineFieldShell } from "@/features/inline-edit/InlineFieldShell";
import { saveErrorMessage } from "@/features/inline-edit/saveError";
import type { ReportedError } from "@/types/reportedError";
import { readCsrfToken } from "@/utils/csrfCookie";

export interface OrgRef {
  id: string;
  name: string;
}

export type SaveOrgResult = { ok: true } | { ok: false; error: ReportedError };

type Draft =
  | { kind: "unchanged" }
  | { kind: "existing"; id: string }
  | { kind: "new"; name: string }
  | { kind: "clear" };

const HIDDEN_ORG_LABEL = "Hidden organization";
const LOADING_LABEL = "Loading organizations...";

export function OrgFieldEditor({
  org,
  orgOptions,
  saveOrg,
  onSaved,
  prefillCurrent = false,
  orgHidden = false,
  canEdit = true,
}: {
  org: OrgRef | null;
  orgOptions: OrgRef[] | undefined;
  saveOrg: (orgId: string | null) => Promise<SaveOrgResult>;
  onSaved: () => void;
  prefillCurrent?: boolean;
  orgHidden?: boolean;
  canEdit?: boolean;
}): React.ReactNode {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Draft>({ kind: "unchanged" });
  const [pending, setPending] = useState(false);
  const [errorId, setErrorId] = useState<ReportedError | null>(null);

  const [requestFailed, setRequestFailed] = useState(false);

  function start(): void {
    setRequestFailed(false);
    setDraft({ kind: "unchanged" });
    setErrorId(null);
    setEditing(true);
  }

  const dirty =
    (draft.kind === "existing" && draft.id !== (org?.id ?? null)) ||
    (draft.kind === "new" && draft.name.trim() !== "") ||
    (draft.kind === "clear" && org !== null);

  async function resolveOrgId(): Promise<string | null | { error: ReportedError }> {
    if (draft.kind === "existing") return draft.id;
    if (draft.kind === "clear") return null;
    if (draft.kind === "new") {
      const r = await createOrgAction(
        { name: draft.name.trim(), address: null, customFields: {} },
        readCsrfToken(),
      );
      if (!r.ok) return { error: r.error };
      setDraft({ kind: "existing", id: r.value.id });
      return r.value.id;
    }
    return org?.id ?? null;
  }

  async function save(): Promise<void> {
    if (!dirty || pending) return;
    setPending(true);
    setErrorId(null);
    setRequestFailed(false);
    try {
      await commit();
    } catch {
      setRequestFailed(true);
    } finally {
      setPending(false);
    }
  }

  async function commit(): Promise<void> {
    const resolved = await resolveOrgId();
    if (resolved !== null && typeof resolved === "object") {
      setErrorId(resolved.error);
      return;
    }
    const r = await saveOrg(resolved);
    if (r.ok) {
      setEditing(false);
      onSaved();
    } else {
      setErrorId(r.error);
    }
  }

  const value =
    org !== null ? (
      <Link
        href={`/contacts/orgs/${org.id}`}
        className="font-semibold text-primary hover:underline"
      >
        {org.name}
      </Link>
    ) : orgHidden ? (
      <span className="text-muted-foreground">{HIDDEN_ORG_LABEL}</span>
    ) : null;
  if (!canEdit) return value ?? "-";

  return (
    <InlineFieldShell
      label="Organization"
      editing={editing}
      onStartEdit={start}
      value={value}
      emptyPrompt="Add organization"
    >
      <div>
        {orgOptions === undefined ? (
          <p className="text-sm text-muted-foreground">{LOADING_LABEL}</p>
        ) : (
          <fieldset disabled={pending} className="min-w-0">
            <EntityCombobox
              label="Organization"
              hideLabel
              options={orgOptions}
              initialValue={prefillCurrent && org !== null ? org : undefined}
              placeholder="Search or add an organization"
              createLabel={(q) => `Add '${q}' as new organization`}
              similarWarning="Similar organization already exists."
              onSelectExisting={(id) => setDraft({ kind: "existing", id })}
              onCreateNew={(name) => setDraft({ kind: "new", name })}
              onClear={() => setDraft({ kind: "clear" })}
            />
          </fieldset>
        )}
        {(errorId !== null || requestFailed) && (
          <p role="alert" className="mt-1 text-xs text-destructive">
            {saveErrorMessage(errorId ?? undefined)}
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
