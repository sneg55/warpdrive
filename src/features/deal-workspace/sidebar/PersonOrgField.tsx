"use client";
import type React from "react";
import { updatePersonAction } from "@/features/contacts/actions";
import { readCsrfToken } from "@/utils/csrfCookie";
import { FieldRow } from "./FieldRow";
import { OrgFieldEditor, type OrgRef } from "./OrgFieldEditor";

export function PersonOrgField({
  personId,
  orgId,
  orgName,
  orgOptions,
  canEdit = true,
  onSaved,
}: {
  personId: string;
  orgId: string | null;
  orgName: string | null;
  orgOptions: OrgRef[] | undefined;
  canEdit?: boolean;
  onSaved: () => void;
}): React.ReactNode {
  return (
    <FieldRow label="Organization" empty={orgId === null}>
      <OrgFieldEditor
        org={orgId !== null && orgName !== null ? { id: orgId, name: orgName } : null}
        orgHidden={orgId !== null && orgName === null}
        orgOptions={orgOptions}
        prefillCurrent
        canEdit={canEdit}
        saveOrg={(next) => updatePersonAction({ id: personId, orgId: next }, readCsrfToken())}
        onSaved={onSaved}
      />
    </FieldRow>
  );
}
