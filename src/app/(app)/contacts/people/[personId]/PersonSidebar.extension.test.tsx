// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { PersonSidebarSectionProps } from "@/types/extensionUi";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    contacts: {
      dealsForPerson: { useQuery: () => ({ data: [] }) },
      orgOptions: { useQuery: () => ({ data: [] }) },
    },
    lead: { forPerson: { useQuery: () => ({ data: [] }) } },
    useUtils: () => ({}),
  },
}));
vi.mock("@/features/intercom/useRefreshSupportConversations", () => ({
  useRefreshSupportConversations: () => vi.fn(),
}));
vi.mock("@/features/deal-workspace/sidebar/PersonSection", () => ({ PersonSection: () => null }));
vi.mock("../../ContactOverviewSection", () => ({
  ContactOverviewSection: () => <p>Overview</p>,
}));
vi.mock("@/extensions/client/personSidebar", () => ({
  PersonSidebarSection: ({ person, baseCurrency }: PersonSidebarSectionProps) => (
    <p>{`Gadgets for ${person.name} in ${baseCurrency}`}</p>
  ),
}));

import type { PersonDetail } from "@/features/contacts/personsRepo";
import { PersonSidebar } from "./PersonSidebar";

it("renders the extension section right after the overview", () => {
  const person = { id: "p1", name: "Ada", orgId: null } as unknown as PersonDetail;
  render(<PersonSidebar person={person} orgName={null} defs={[]} baseCurrency="EUR" />);
  expect(screen.getByText("Overview").nextElementSibling).toBe(
    screen.getByText("Gadgets for Ada in EUR"),
  );
});
