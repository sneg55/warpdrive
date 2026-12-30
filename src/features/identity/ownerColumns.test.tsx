// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ActivityRow } from "@/features/activities/ActivityRow";
import type { ActivityTableRow } from "@/features/activities/activityRows";
import { DealListTableBody } from "@/features/deals/DealListTableBody";
import type { DealListRow } from "@/features/deals/dealListTypes";
import { LEAD_COLUMNS } from "@/features/leads/inbox/columns";
import { LeadCell } from "@/features/leads/inbox/LeadCell";
import type { LeadRow } from "@/features/leads/leadRepo";

vi.mock("@/lib/trpc-client", () => ({
  trpc: { labels: { listByTarget: { useQuery: () => ({ data: [] }) } } },
}));

afterEach(cleanup);

const PHOTO = "/api/users/u1/avatar?v=1";
const OWNER = "ada.king@example.com";

function expectStandardOwner(): void {
  expect(screen.getByRole("img", { name: "Ada King" })).toHaveAttribute("src", PHOTO);
  expect(screen.getByText("Ada King")).toBeInTheDocument();
}

it("shows the owner's photo and readable name in the leads list", () => {
  const column = LEAD_COLUMNS.find((c) => c.key === "owner");
  if (column === undefined) throw new Error("no owner column");
  const row = { ownerName: OWNER, ownerAvatarUrl: PHOTO, labels: [] } as unknown as LeadRow;
  render(<LeadCell column={column} row={row} now={null} currency="USD" zone="UTC" />);
  expectStandardOwner();
});

it("shows the assignee's photo and readable name in the activities list", () => {
  const row = {
    id: "a1",
    subject: "Call",
    typeKey: "call",
    priority: null,
    done: false,
    dueAtIso: null,
    allDay: false,
    durationMinutes: null,
    assigneeName: OWNER,
    assigneeAvatarUrl: PHOTO,
    dealId: null,
    personId: null,
    personName: null,
    personEmail: null,
    personPhone: null,
    orgId: null,
    orgName: null,
  } as unknown as ActivityTableRow;
  render(
    <table>
      <tbody>
        <ActivityRow
          row={row}
          selected={false}
          onToggleSelect={() => {}}
          onToggleDone={() => {}}
          donePending={false}
          onRowClick={() => {}}
          cursor={false}
          zone="UTC"
        />
      </tbody>
    </table>,
  );
  expectStandardOwner();
});

it("draws the deals list owner the same way", () => {
  const row = {
    id: "d1",
    ownerName: OWNER,
    ownerAvatarUrl: PHOTO,
    customFields: {},
  } as unknown as DealListRow;
  render(
    <table>
      <DealListTableBody
        rowWindow={{ visible: [row], hasMore: false, remaining: 0, showMore: () => {} }}
        rowCount={1}
        visibleColumns={[{ key: "owner", header: "Owner" }]}
        colSpan={2}
        selected={new Set()}
        onToggleRow={() => {}}
        stageNameById={new Map()}
        editingId={null}
        onStartEdit={() => {}}
        onCancelEdit={() => {}}
        onCommitTitle={() => {}}
        currency="USD"
      />
    </table>,
  );
  expectStandardOwner();
});
