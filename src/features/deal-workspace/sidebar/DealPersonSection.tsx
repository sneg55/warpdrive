"use client";

import { useRouter } from "next/navigation";
import type React from "react";
import { useState } from "react";
import { STRINGS } from "@/constants/strings";
import type { Person } from "@/db/schema";
import type { PersonMatchCandidate } from "@/features/contacts/personOptionsRepo";
import { useDealActionError } from "@/features/deal-workspace/DealActionErrorProvider";
import { updateDealAction } from "@/features/deals/updateAction";
import { trpc } from "@/lib/trpc-client";
import type { CustomFieldDef } from "@/types/customFields";
import { readCsrfToken } from "@/utils/csrfCookie";
import { CollapsibleSection } from "../CollapsibleSection";
import { PersonLinkEditor } from "./PersonLinkEditor";
import { PersonSection } from "./PersonSection";
import { PersonSwitchDialog } from "./PersonSwitchDialog";
import { SectionHeaderMenu, type SectionHeaderMenuItem } from "./SectionHeaderMenu";
import { SidebarFieldRow } from "./SidebarFieldRow";

const NONE: ReadonlySet<string> = new Set();

function emptyRows(hidden: ReadonlySet<string>): string[] {
  return ["Name"]
    .concat(hidden.has("firstName") ? [] : ["First name"])
    .concat(hidden.has("lastName") ? [] : ["Last name"])
    .concat(hidden.has("phones") ? [] : ["Phone"])
    .concat(hidden.has("emails") ? [] : ["Email"]);
}

export function DealPersonSection({
  person,
  dealId,
  expectedUpdatedAt,
  personOptions,
  menuItems,
  bulkEditing,
  onStartBulk,
  onExitBulk,
  hidden = NONE,
  customFieldDefs = [],
  currency,
}: {
  person: Person | null;
  dealId: string;
  expectedUpdatedAt: string;
  personOptions: PersonMatchCandidate[];
  menuItems: SectionHeaderMenuItem[];
  bulkEditing: boolean;
  onStartBulk: () => void;
  onExitBulk: () => void;
  hidden?: ReadonlySet<string>;
  customFieldDefs?: CustomFieldDef[];
  currency: string;
}): React.ReactNode {
  const router = useRouter();
  const reportError = useDealActionError();
  const utils = trpc.useUtils();
  const [switchOpen, setSwitchOpen] = useState(false);
  const menu = STRINGS.dealSidebar.menu;

  async function savePersonLink(personId: string | null): Promise<void> {
    const r = await updateDealAction({ dealId, expectedUpdatedAt, personId }, readCsrfToken());
    if (!r.ok) {
      reportError(r.error.id);
      return;
    }
    setSwitchOpen(false);
    await refreshLinkedReads();
  }

  async function refreshLinkedReads(): Promise<void> {
    await Promise.all([
      utils.deal.participants.invalidate({ dealId }),
      utils.contacts.dealsForPerson.invalidate(),
      utils.contacts.personOptions.invalidate(),
      utils.intercom.list.invalidate(),
      utils.brevo.list.invalidate(),
      utils.xDms.dealConversations.invalidate({ dealId }),
    ]);
    router.refresh();
  }

  if (person !== null) {
    return (
      <>
        <PersonSection
          person={person}
          menuItems={[
            { label: menu.switchPerson, onSelect: () => setSwitchOpen(true) },
            {
              label: menu.unlinkPerson,
              onSelect: () => void savePersonLink(null),
              destructive: true,
            },
            ...menuItems,
          ]}
          bulkEditing={bulkEditing}
          onStartBulk={onStartBulk}
          onExitBulk={onExitBulk}
          hidden={hidden}
          customFieldDefs={customFieldDefs}
          currency={currency}
          showLabels
          onSaved={() => void refreshLinkedReads()}
        />
        {switchOpen && (
          <PersonSwitchDialog
            open
            currentPersonId={person.id}
            onOpenChange={setSwitchOpen}
            onSave={savePersonLink}
          />
        )}
      </>
    );
  }

  return (
    <CollapsibleSection
      title="Person"
      headerActions={() => (
        <SectionHeaderMenu sectionLabel="Person" onEdit={onStartBulk} menuItems={menuItems} />
      )}
    >
      {bulkEditing ? (
        <PersonLinkEditor
          dealId={dealId}
          expectedUpdatedAt={expectedUpdatedAt}
          personOptions={personOptions}
          hidden={hidden}
          customFieldDefs={customFieldDefs}
          onDone={() => {
            onExitBulk();
            void refreshLinkedReads();
          }}
          onError={reportError}
        />
      ) : (
        emptyRows(hidden).map((label) => (
          <SidebarFieldRow key={label} label={label} value="-" empty readOnly />
        ))
      )}
    </CollapsibleSection>
  );
}
