"use client";
import type React from "react";
import { updateDealAction } from "@/features/deals/updateAction";
import { readCsrfToken } from "@/utils/csrfCookie";
import { OrgFieldEditor, type OrgRef } from "./OrgFieldEditor";

export function InlineOrgField({
  dealId,
  expectedUpdatedAt,
  org,
  orgOptions,
  onSaved,
}: {
  dealId: string;
  expectedUpdatedAt: string;
  org: OrgRef | null;
  orgOptions: OrgRef[];
  onSaved: () => void;
}): React.ReactNode {
  return (
    <OrgFieldEditor
      org={org}
      orgOptions={orgOptions}
      saveOrg={(orgId) => updateDealAction({ dealId, expectedUpdatedAt, orgId }, readCsrfToken())}
      onSaved={onSaved}
    />
  );
}
