"use client";
import type React from "react";
import { OrgFieldEditor, type OrgRef } from "./OrgFieldEditor";
import { useLinkDealRecord } from "./useLinkDealRecord";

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
  const linkDeal = useLinkDealRecord(dealId, expectedUpdatedAt);
  return (
    <OrgFieldEditor
      org={org}
      orgOptions={orgOptions}
      saveOrg={(orgId) => linkDeal({ orgId })}
      onSaved={onSaved}
    />
  );
}
