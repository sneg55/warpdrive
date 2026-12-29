// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import type { LeadActionsProps } from "@/types/extensionUi";

const push = vi.fn();
const invalidateLeadList = vi.fn(() => Promise.resolve());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    customFields: { listDefs: { useQuery: () => ({ data: [], isLoading: false }) } },
    useUtils: () => ({ lead: { list: { invalidate: invalidateLeadList } } }),
  },
}));
vi.mock("../leadServerActions", () => ({}));
vi.mock("@/components/shell/ActionErrorProvider", () => ({ useActionError: () => vi.fn() }));
vi.mock("@/features/labels/useLabelChipResolver", () => ({
  useLabelChipResolver: () => () => [],
}));
vi.mock("@/extensions/client/leadActions", () => ({
  LeadActions: ({ lead, leaveForList }: LeadActionsProps) => (
    <button type="button" onClick={() => void leaveForList()}>{`Park ${lead.title}`}</button>
  ),
}));

import type { LeadDetail } from "../leadRepo";
import { LeadHeader } from "./LeadHeader";

it("places extension actions between Convert and Archive and lets them return to the list", async () => {
  const lead = {
    id: "l1",
    title: "Acme lead",
    labels: [],
    archivedAt: null,
    convertedDealId: null,
    updatedAt: new Date("2026-06-01T00:00:00Z"),
    customFields: {},
  } as unknown as LeadDetail;
  render(<LeadHeader lead={lead} />);
  const park = screen.getByRole("button", { name: "Park Acme lead" });
  expect(park.previousElementSibling).toHaveTextContent("Convert to deal");
  expect(park.nextElementSibling).toHaveTextContent("Archive");

  await userEvent.setup().click(park);
  expect(push).toHaveBeenCalledWith("/leads");
  expect(invalidateLeadList).toHaveBeenCalled();
});
