// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { stubRadixDom } from "@/test/radixDom";

beforeAll(stubRadixDom);

vi.mock("./useInlineEdit", () => ({
  useInlineEdit: () => ({ editCell: vi.fn() }),
}));

import { DealList, type DealListProps, type DealListRow } from "./DealList";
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

function baseProps(onBulkStage: DealListProps["onBulkStage"]) {
  return {
    pipelineId: "p1",
    rows,
    total: rows.length,
    totalValue: "3000.00",
    stages: [
      { id: "s1", name: "Qualified" },
      { id: "s2", name: "Proposal" },
    ],
    pipelines: [
      {
        id: "p1",
        name: "Sales",
        stages: [
          { id: "s1", name: "Qualified" },
          { id: "s2", name: "Proposal" },
        ],
      },
      { id: "p2", name: "Onboarding", stages: [{ id: "o1", name: "Kickoff" }] },
    ],
    onBulkStage,
    visibleColumns: DEAL_LIST_COLUMNS.filter((c) => c.defaultVisible === true),
    currency: "USD",
  };
}

function selectAllAndPick(stageName: string): void {
  fireEvent.click(screen.getByRole("checkbox", { name: "Select all deals" }));
  fireEvent.click(screen.getByRole("button", { name: "Move to..." }));
  fireEvent.click(screen.getByRole("radio", { name: stageName }));
}

describe("DealList bulk stage move", () => {
  it("moves nothing until the move is confirmed", () => {
    const onBulkStage = vi.fn(() => Promise.resolve(true));
    render(<DealList {...baseProps(onBulkStage)} />);

    selectAllAndPick("Proposal");

    expect(onBulkStage).not.toHaveBeenCalled();
  });

  it("names how many deals move and where they land", () => {
    render(<DealList {...baseProps(() => Promise.resolve(true))} />);

    selectAllAndPick("Proposal");

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Move 3 deals");
    expect(dialog).toHaveTextContent("Sales");
    expect(screen.getByRole("radio", { name: "Proposal" })).toBeChecked();
  });

  it("keeps the selection and moves nothing when the move is cancelled", () => {
    const onBulkStage = vi.fn(() => Promise.resolve(true));
    render(<DealList {...baseProps(onBulkStage)} />);

    selectAllAndPick("Proposal");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onBulkStage).not.toHaveBeenCalled();
    expect(screen.getByText("3 selected")).toBeInTheDocument();
  });

  it("performs the move once confirmed", async () => {
    const onBulkStage = vi.fn(() => Promise.resolve(true));
    render(<DealList {...baseProps(onBulkStage)} />);

    selectAllAndPick("Proposal");
    fireEvent.click(screen.getByRole("button", { name: "Move deals" }));

    await vi.waitFor(() =>
      expect(onBulkStage).toHaveBeenCalledWith(["d1", "d2", "d3"], { toStageId: "s2" }),
    );
  });

  it("names the pipeline when the deals go to another one", async () => {
    const onBulkStage = vi.fn(() => Promise.resolve(true));
    render(<DealList {...baseProps(onBulkStage)} />);

    fireEvent.click(screen.getByRole("checkbox", { name: "Select all deals" }));
    fireEvent.click(screen.getByRole("button", { name: "Move to..." }));
    fireEvent.click(screen.getByRole("combobox", { name: "Pipeline" }));
    fireEvent.click(screen.getByRole("option", { name: "Onboarding" }));
    fireEvent.click(screen.getByRole("button", { name: "Move deals" }));

    await vi.waitFor(() =>
      expect(onBulkStage).toHaveBeenCalledWith(["d1", "d2", "d3"], {
        toPipelineId: "p2",
        toStageId: "o1",
      }),
    );
  });
});
