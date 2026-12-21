"use client";
import type React from "react";
import { createOrgAction } from "@/features/contacts/actions";
import { saveErrorMessage } from "@/features/inline-edit/saveError";
import type { ReportedError } from "@/types/reportedError";
import { readCsrfToken } from "@/utils/csrfCookie";
import {
  type CreateOutcome,
  LinkedRecordEditor,
  type LinkedRecordText,
  type LinkedRef,
} from "./LinkedRecordEditor";

export type OrgRef = LinkedRef;
export type SaveOrgResult = { ok: true } | { ok: false; error: ReportedError };

const TEXT: LinkedRecordText = {
  label: "Organization",
  hidden: "Hidden organization",
  loading: "Loading organizations...",
  emptyPrompt: "Add organization",
  placeholder: "Search or add an organization",
  createLabel: (name) => `Add '${name}' as new organization`,
  similarWarning: "Similar organization already exists.",
};

async function createOrg(name: string): Promise<CreateOutcome> {
  const r = await createOrgAction({ name, address: null, customFields: {} }, readCsrfToken());
  return r.ok ? { ok: true, id: r.value.id } : { ok: false, message: saveErrorMessage(r.error) };
}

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
  return (
    <LinkedRecordEditor
      text={TEXT}
      current={org}
      currentHidden={orgHidden}
      hrefFor={(id) => `/contacts/orgs/${id}`}
      options={orgOptions}
      create={createOrg}
      link={async (id) => {
        const r = await saveOrg(id);
        return r.ok ? r : { ok: false, message: saveErrorMessage(r.error) };
      }}
      onSaved={onSaved}
      prefillCurrent={prefillCurrent}
      canEdit={canEdit}
    />
  );
}
