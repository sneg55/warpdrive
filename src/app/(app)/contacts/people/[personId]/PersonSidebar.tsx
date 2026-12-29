"use client";
import { useRouter } from "next/navigation";
import type React from "react";
import { useState } from "react";
import { CONTACT_SIDEBAR_STRINGS } from "@/constants/contactSidebarStrings";
import { STRINGS } from "@/constants/strings";
import { PersonSidebarSection } from "@/extensions/client/personSidebar";
import type { PersonDetail } from "@/features/contacts/personsRepo";
import { CollapsibleSection } from "@/features/deal-workspace/CollapsibleSection";
import { PersonOrgField } from "@/features/deal-workspace/sidebar/PersonOrgField";
import { PersonSection } from "@/features/deal-workspace/sidebar/PersonSection";
import { useRefreshSupportConversations } from "@/features/intercom/useRefreshSupportConversations";
import { trpc } from "@/lib/trpc-client";
import type { CustomFieldDef } from "@/types/customFields";
import { ContactOverviewSection } from "../../ContactOverviewSection";
import { ListPanel } from "../../contactDetail.shared";
import { customizeFieldsItem } from "../../contactSectionMenu";
import { LinkedDealRow } from "../../LinkedDealRow";
import { LinkedLeadRow } from "../../LinkedLeadRow";

const sections = CONTACT_SIDEBAR_STRINGS.sections;

export function PersonSidebar({
  person,
  orgName,
  defs,
  hiddenBuiltins = new Set(),
  baseCurrency,
  canEdit = true,
}: {
  person: PersonDetail;
  orgName: string | null;
  defs: CustomFieldDef[];
  hiddenBuiltins?: ReadonlySet<string>;
  baseCurrency: string;
  canEdit?: boolean;
}): React.ReactNode {
  const router = useRouter();
  const [personBulkEditing, setPersonBulkEditing] = useState(false);
  const deals = trpc.contacts.dealsForPerson.useQuery({ personId: person.id }).data ?? [];
  const leads = trpc.lead.forPerson.useQuery({ personId: person.id }).data ?? [];
  const orgOptions = trpc.contacts.orgOptions.useQuery().data;
  const refreshSupport = useRefreshSupportConversations();
  const utils = trpc.useUtils();
  const onSaved = (): void => {
    refreshSupport();
    void utils.email.listMessagesForContact.invalidate({ personId: person.id });
  };

  const onOrgSaved = (): void => {
    void utils.contacts.orgOptions.invalidate();
    void utils.contacts.listPeopleForOrg.invalidate();
    router.refresh();
  };

  return (
    <aside className="space-y-2 min-w-0 lg:order-first">
      <PersonSection
        person={person}
        menuItems={[
          customizeFieldsItem(
            (href) => router.push(href),
            "person",
            STRINGS.dealSidebar.menu.customizeFields,
          ),
        ]}
        bulkEditing={personBulkEditing}
        onStartBulk={() => setPersonBulkEditing(true)}
        onExitBulk={() => setPersonBulkEditing(false)}
        hidden={hiddenBuiltins}
        customFieldDefs={defs}
        currency={baseCurrency}
        onSaved={onSaved}
        organizationRow={
          hiddenBuiltins.has("org") ? null : (
            <PersonOrgField
              personId={person.id}
              orgId={person.orgId}
              orgName={orgName}
              orgOptions={orgOptions}
              canEdit={canEdit}
              onSaved={onOrgSaved}
            />
          )
        }
      />

      <ContactOverviewSection entityType="person" entityId={person.id} />

      <PersonSidebarSection person={person} baseCurrency={baseCurrency} />

      <CollapsibleSection title={sections.deals}>
        <ListPanel
          items={deals}
          empty="No deals yet."
          render={(deal) => <LinkedDealRow key={deal.id} deal={deal} />}
        />
      </CollapsibleSection>

      <CollapsibleSection title={sections.leads}>
        <ListPanel
          items={leads}
          empty={CONTACT_SIDEBAR_STRINGS.leads.empty}
          render={(lead) => <LinkedLeadRow key={lead.id} lead={lead} />}
        />
      </CollapsibleSection>
    </aside>
  );
}
