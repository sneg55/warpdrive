// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Goal } from "@/db/schema/goals";

const { deleteGoalAction } = vi.hoisted(() => ({ deleteGoalAction: vi.fn() }));
vi.mock("@/features/goals/actions", () => ({ deleteGoalAction }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));

import { GoalsTable } from "./GoalsTable";

afterEach(cleanup);

function goal(overrides: Partial<Goal>): Goal {
  return {
    id: "g1",
    subject: "activity",
    action: "completed",
    metric: "count",
    assigneeKind: "company",
    assigneeId: null,
    pipelineId: null,
    activityTypeId: null,
    interval: "monthly",
    target: "200.00",
    startsOn: "2026-08-24",
    endsOn: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
    ...overrides,
  };
}

describe("GoalsTable", () => {
  it("states a count target as a whole number", () => {
    render(
      <GoalsTable goals={[goal({})]} assigneeNames={{}} onChanged={() => {}} onEdit={() => {}} />,
    );
    expect(screen.getByText("200")).toBeInTheDocument();
  });

  it("drops the empty cents from a whole-money target", () => {
    render(
      <GoalsTable
        goals={[goal({ subject: "deal", action: "won", metric: "value", target: "20000.00" })]}
        assigneeNames={{}}
        onChanged={() => {}}
        onEdit={() => {}}
      />,
    );
    expect(screen.getByText("20,000")).toBeInTheDocument();
  });

  it("names the missing goals.manage permission when a delete is denied", async () => {
    deleteGoalAction.mockResolvedValue({
      ok: false,
      error: { id: "E_PERM_001", denial: { kind: "flag", flag: "goals.manage" } },
    });
    render(
      <GoalsTable goals={[goal({})]} assigneeNames={{}} onChanged={() => {}} onEdit={() => {}} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    const confirm = screen.getAllByRole("button", { name: "Delete" });
    fireEvent.click(confirm[confirm.length - 1] as HTMLElement);
    expect(await screen.findByRole("alert")).toHaveTextContent("goals.manage");
  });
});
