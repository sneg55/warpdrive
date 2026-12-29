// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { DealSidebarSectionProps } from "@/types/extensionUi";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/features/deals/updateAction", () => ({ updateDealAction: vi.fn() }));
vi.mock("./DealSummaryActionList", () => ({ DealSummaryActionList: () => null }));
vi.mock("./sidebar/DealPersonSection", () => ({ DealPersonSection: () => null }));
vi.mock("./sidebar/ParticipantsSection", () => ({ ParticipantsSection: () => null }));
vi.mock("./sidebar/RecordOrganizationSection", () => ({ RecordOrganizationSection: () => null }));
vi.mock("./sidebar/SourceBlock", () => ({ SourceBlock: () => null }));
vi.mock("@/extensions/client/dealSidebar", () => ({
  DealSidebarSection: ({ workspace, baseCurrency }: DealSidebarSectionProps) => (
    <p>{`Gadgets for ${workspace.deal.title} in ${baseCurrency}`}</p>
  ),
}));

import { DealSidebar } from "./DealSidebar";
import type { DealWorkspace } from "./summaryRepo";

it("renders the extension section after every core section", () => {
  const workspace = {
    deal: {
      id: "d1",
      title: "Acme",
      value: null,
      labels: [],
      createdAt: new Date("2026-01-01T00:00:00Z"),
      updatedAt: new Date("2026-01-02T00:00:00Z"),
      lastActivityAt: null,
      customFields: {},
    },
    person: null,
    org: null,
    customFieldDefs: [],
  } as unknown as DealWorkspace;
  render(
    <DealSidebar
      workspace={workspace}
      now={new Date("2026-01-03T00:00:00Z")}
      isHidden={() => false}
      baseCurrency="EUR"
    />,
  );
  const section = screen.getByText("Gadgets for Acme in EUR");
  expect(section.parentElement?.lastElementChild).toBe(section);
});
