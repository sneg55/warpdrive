// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
});

vi.mock("./useInlineEdit", () => ({
  useInlineEdit: () => ({ editCell: vi.fn() }),
}));

import { DealList, type DealListRow } from "./DealList";
import { DEAL_LIST_COLUMNS } from "./dealListColumns";

afterEach(cleanup);

function makeRow(i: number): DealListRow {
  return {
    id: `d${i}`,
    title: `Deal ${i}`,
    value: "1000.00",
    stageId: "s1",
    boardPosition: `${i}`,
    ownerId: "u1",
    personId: null,
    orgId: null,
    ownerName: "User A",
    orgName: null,
    nextActivityAt: null,
    lastActivityAt: null,
    stageEnteredAt: new Date("2026-06-24T00:00:00Z"),
    updatedAt: "2026-06-24T00:00:00Z",
    customFields: {},
  };
}

const rows = [makeRow(1), makeRow(2), makeRow(3)];

type OnBulkOwner = (ids: string[], ownerId: string) => Promise<boolean>;

function show(onBulkOwner: OnBulkOwner | undefined): void {
  render(
    <DealList
      pipelineId="p1"
      rows={rows}
      total={rows.length}
      totalValue="3000.00"
      stages={[{ id: "s1", name: "Qualified" }]}
      pipelines={[]}
      onBulkStage={() => Promise.resolve(true)}
      onBulkOwner={onBulkOwner}
      assignableUsers={[
        { id: "u1", name: "User A" },
        { id: "u2", name: "Ben Ortiz" },
      ]}
      visibleColumns={DEAL_LIST_COLUMNS.filter((c) => c.defaultVisible === true)}
      currency="USD"
    />,
  );
  fireEvent.click(screen.getByRole("checkbox", { name: "Select all deals" }));
}

function pickBen(): void {
  fireEvent.click(screen.getByRole("combobox", { name: "Change owner" }));
  fireEvent.click(screen.getByRole("option", { name: "Ben Ortiz" }));
}

function confirm(): void {
  fireEvent.click(screen.getByRole("button", { name: "Change owner" }));
}

describe("DealList bulk owner change", () => {
  it("names the count and the new owner, and changes nothing before the confirmation", () => {
    const onBulkOwner = vi.fn<OnBulkOwner>(() => Promise.resolve(true));
    show(onBulkOwner);

    pickBen();

    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("Change the owner of 3 deals to Ben Ortiz?");
    expect(dialog).toHaveTextContent("You may lose sight of deals that only their owner can see.");
    expect(onBulkOwner).not.toHaveBeenCalled();
  });

  it("keeps the selection and changes nothing when cancelled", () => {
    const onBulkOwner = vi.fn<OnBulkOwner>(() => Promise.resolve(true));
    show(onBulkOwner);

    pickBen();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onBulkOwner).not.toHaveBeenCalled();
    expect(screen.getByText("3 selected")).toBeInTheDocument();
  });

  it("changes the selected deals once confirmed and clears the selection", async () => {
    const onBulkOwner = vi.fn<OnBulkOwner>(() => Promise.resolve(true));
    show(onBulkOwner);

    pickBen();
    confirm();

    expect(onBulkOwner).toHaveBeenCalledWith(["d1", "d2", "d3"], "u2");
    await vi.waitFor(() => expect(screen.queryByRole("toolbar")).not.toBeInTheDocument());
  });

  it("blocks a second change while one is saving, then keeps the selection if it failed", async () => {
    let settle: (applied: boolean) => void = () => undefined;
    show(
      () =>
        new Promise<boolean>((resolve) => {
          settle = resolve;
        }),
    );

    pickBen();
    confirm();
    await vi.waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Change owner" })).toBeDisabled(),
    );

    settle(false);

    await vi.waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Change owner" })).toBeEnabled(),
    );
    expect(screen.getByText("3 selected")).toBeInTheDocument();
  });

  it("offers no owner control without a handler", () => {
    show(undefined);

    expect(screen.getByRole("toolbar", { name: "Bulk actions" })).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Change owner" })).not.toBeInTheDocument();
  });
});
