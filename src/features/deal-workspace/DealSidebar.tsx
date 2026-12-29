"use client";
import { useRouter } from "next/navigation";
import type React from "react";
import { useState } from "react";
import type { DealBlockId } from "@/constants/dealBlocks";
import {
  type DealSidebarSectionId,
  type DealSidebarSectionPreference,
  normalizeDealSidebarSections,
} from "@/constants/dealSidebarSections";
import { STRINGS } from "@/constants/strings";
import { DealSidebarSection } from "@/extensions/client/dealSidebar";
import type { PersonMatchCandidate } from "@/features/contacts/personOptionsRepo";
import { useDealActionError } from "@/features/deal-workspace/DealActionErrorProvider";
import { updateDealAction } from "@/features/deals/updateAction";
import { formatDateTime } from "@/lib/formatDateTime";
import { FALLBACK_ZONE } from "@/lib/localDayRange";
import { useViewerZone } from "@/lib/useViewerZone";
import { err, ok } from "@/types/result";
import { readCsrfToken } from "@/utils/csrfCookie";
import { CollapsibleSection } from "./CollapsibleSection";
import { DealSummaryActionList } from "./DealSummaryActionList";
import { dealOverview } from "./dealOverview";
import type { CustomFieldsSave } from "./sidebar/customFieldsSave";
import { DealPersonSection } from "./sidebar/DealPersonSection";
import { FieldRow } from "./sidebar/FieldRow";
import { ManageSectionsDialog } from "./sidebar/ManageSectionsDialogLazy";
import { OrgSwitchDialog } from "./sidebar/OrgSwitchDialog";
import { ParticipantsSection } from "./sidebar/ParticipantsSection";
import { RecordOrganizationSection } from "./sidebar/RecordOrganizationSection";
import { SectionHeaderMenu, type SectionHeaderMenuItem } from "./sidebar/SectionHeaderMenu";
import { SourceBlock } from "./sidebar/SourceBlock";
import type { DealWorkspace } from "./summaryRepo";

const FIELD_SETTINGS_PATH = "/settings/fields";

const NONE: ReadonlySet<string> = new Set();

function fieldsPath(entity: "deal" | "person" | "organization"): string {
  return `${FIELD_SETTINGS_PATH}?entity=${entity}`;
}

export function DealSidebar({
  workspace,
  now,
  isHidden,
  baseCurrency,
  orgOptions = [],
  personOptions = [],
  sidebarSections,
  onSidebarSectionsChange,
  hiddenOrgFields = NONE,
  hiddenPersonFields = NONE,
}: {
  workspace: DealWorkspace;
  now: Date;
  isHidden: (id: DealBlockId) => boolean;
  baseCurrency: string;
  orgOptions?: Array<{ id: string; name: string }>;
  personOptions?: PersonMatchCandidate[];
  sidebarSections?: DealSidebarSectionPreference[];
  onSidebarSectionsChange?: (sections: DealSidebarSectionPreference[]) => void;
  hiddenOrgFields?: ReadonlySet<string>;
  hiddenPersonFields?: ReadonlySet<string>;
}): React.ReactNode {
  const zone = useViewerZone();
  const {
    deal,
    person,
    org,
    customFieldDefs,
    personCustomFieldDefs = [],
    organizationCustomFieldDefs = [],
  } = workspace;
  const router = useRouter();
  const reportError = useDealActionError();
  const [orgDialogOpen, setOrgDialogOpen] = useState(false);
  const [manageSectionsOpen, setManageSectionsOpen] = useState(false);
  const [bulkSection, setBulkSection] = useState<DealSidebarSectionId | null>(null);
  const exitBulk = (): void => setBulkSection(null);
  const expectedUpdatedAt = new Date(deal.updatedAt).toISOString();
  const overview = dealOverview(deal.createdAt, deal.lastActivityAt, now, zone ?? FALLBACK_ZONE);
  const sectionPrefs = normalizeDealSidebarSections(sidebarSections);
  const sections = STRINGS.dealSidebar.sections;
  const menu = STRINGS.dealSidebar.menu;

  async function saveOrgLink(orgId: string | null): Promise<void> {
    const r = await updateDealAction(
      { dealId: deal.id, expectedUpdatedAt, orgId },
      readCsrfToken(),
    );
    if (r.ok) {
      setOrgDialogOpen(false);
      router.refresh();
    } else {
      reportError(r.error);
    }
  }

  const saveDealCustomFields: CustomFieldsSave = async (patch) => {
    const r = await updateDealAction(
      { dealId: deal.id, expectedUpdatedAt, customFields: patch },
      readCsrfToken(),
    );
    return r.ok ? ok(r.deal) : err(r.error);
  };

  function sectionActions(
    label: string,
    menuItems: SectionHeaderMenuItem[],
    opts: { bulkSectionId?: DealSidebarSectionId; noEdit?: boolean } = {},
  ): (ctx: { hideEmpty: boolean; showEmptyFields: () => void }) => React.ReactNode {
    return ({ showEmptyFields }) => (
      <SectionHeaderMenu
        sectionLabel={label}
        onEdit={
          opts.noEdit === true
            ? undefined
            : opts.bulkSectionId !== undefined
              ? () => setBulkSection(opts.bulkSectionId ?? null)
              : showEmptyFields
        }
        menuItems={menuItems}
      />
    );
  }

  const dealFieldsItem = {
    label: menu.customizeFields,
    onSelect: () => router.push(fieldsPath("deal")),
  };
  const orgMenuItems: SectionHeaderMenuItem[] = [
    {
      label: menu.switchOrganization,
      disabled: orgOptions.length === 0,
      onSelect: () => setOrgDialogOpen(true),
    },
    { label: menu.unlinkOrganization, onSelect: () => void saveOrgLink(null), destructive: true },
    { label: menu.customizeFields, onSelect: () => router.push(fieldsPath("organization")) },
  ];

  const renderedSections: Record<DealSidebarSectionId, React.ReactNode> = {
    summary: !isHidden("summary") ? (
      <CollapsibleSection
        key="summary"
        title={sections.summary}
        showFilter={false}
        headerActions={() => (
          <SectionHeaderMenu
            sectionLabel={sections.summary}
            menuItems={[
              { label: menu.customizeSummary, onSelect: () => router.push(fieldsPath("deal")) },
              { label: menu.manageSections, onSelect: () => setManageSectionsOpen(true) },
            ]}
          />
        )}
      >
        <DealSummaryActionList
          deal={{
            id: deal.id,
            updatedAt: deal.updatedAt,
            value: deal.value !== null ? Number(deal.value) : null,
            expectedCloseDate: deal.expectedCloseDate,
            labels: deal.labels,
          }}
          person={person !== null ? { id: person.id, name: person.name } : null}
          personHidden={person === null && deal.personId !== null}
          org={org !== null ? { id: org.id, name: org.name } : null}
          orgOptions={orgOptions}
          baseCurrency={baseCurrency}
        />
      </CollapsibleSection>
    ) : null,

    source: (
      <CollapsibleSection
        key="source"
        title={sections.source}
        headerActions={sectionActions(sections.source, [dealFieldsItem], {
          bulkSectionId: "source",
        })}
      >
        <SourceBlock
          dealId={deal.id}
          updatedAt={deal.updatedAt}
          sourceChannel={deal.sourceChannel}
          sourceChannelId={deal.sourceChannelId}
          bulkEditing={bulkSection === "source"}
          onExitBulk={exitBulk}
        />
      </CollapsibleSection>
    ),

    person: !isHidden("person") ? (
      <DealPersonSection
        key="person"
        person={person}
        dealId={deal.id}
        expectedUpdatedAt={expectedUpdatedAt}
        personOptions={personOptions}
        menuItems={[
          { label: menu.customizeFields, onSelect: () => router.push(fieldsPath("person")) },
        ]}
        bulkEditing={bulkSection === "person"}
        onStartBulk={() => setBulkSection("person")}
        onExitBulk={exitBulk}
        hidden={hiddenPersonFields}
        customFieldDefs={personCustomFieldDefs}
        currency={baseCurrency}
      />
    ) : null,

    participants: (
      <ParticipantsSection
        key="participants"
        title={sections.participants}
        dealId={deal.id}
        orgId={org?.id ?? null}
        orgName={org?.name ?? null}
      />
    ),

    organization: (
      <RecordOrganizationSection
        key="organization"
        hidden={isHidden("organization")}
        org={org}
        orgMenuItems={orgMenuItems}
        bulkEditing={bulkSection === "organization"}
        onStartBulk={() => setBulkSection("organization")}
        onExitBulk={exitBulk}
        hiddenOrgFields={hiddenOrgFields}
        organizationCustomFieldDefs={organizationCustomFieldDefs}
        currency={baseCurrency}
        customFields={deal.customFields as Record<string, unknown>}
        customFieldDefs={customFieldDefs}
        onSaveCustomFields={saveDealCustomFields}
        detailsTitle={sections.details}
        detailsMenuItems={[dealFieldsItem]}
      />
    ),

    overview: (
      <CollapsibleSection
        key="overview"
        title={sections.overview}
        headerActions={sectionActions(sections.overview, [dealFieldsItem])}
      >
        <FieldRow label="Deal age">
          <span className="tabular-nums">{overview.ageDays}</span> days
        </FieldRow>
        <FieldRow label="Inactive">
          <span className="tabular-nums">{overview.inactiveDays}</span> days
        </FieldRow>
        <FieldRow label="Created">
          <span className="tabular-nums">
            {zone === null
              ? null
              : formatDateTime(deal.createdAt, zone, {
                  year: "numeric",
                  month: "numeric",
                  day: "numeric",
                })}
          </span>
        </FieldRow>
      </CollapsibleSection>
    ),
  };

  return (
    <aside className="min-w-0 space-y-2">
      <ManageSectionsDialog
        open={manageSectionsOpen}
        sections={sectionPrefs}
        onOpenChange={setManageSectionsOpen}
        onSaved={(next) => onSidebarSectionsChange?.(next)}
      />
      <OrgSwitchDialog
        open={orgDialogOpen}
        currentOrgId={org?.id ?? null}
        options={orgOptions}
        onOpenChange={setOrgDialogOpen}
        onSave={saveOrgLink}
      />
      {sectionPrefs.map((section) => (section.visible ? renderedSections[section.id] : null))}
      <DealSidebarSection workspace={workspace} baseCurrency={baseCurrency} />
    </aside>
  );
}
