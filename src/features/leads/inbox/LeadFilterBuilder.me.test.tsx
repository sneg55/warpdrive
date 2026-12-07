// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    labels: {
      listByTarget: { useQuery: () => ({ data: [] }) },
      appliedNames: { useQuery: () => ({ data: [] }) },
    },
  },
}));

import { LeadFilterBuilder } from "./LeadFilterBuilder";

afterEach(cleanup);

it("lists Me first in the owner value picker", () => {
  render(
    <LeadFilterBuilder users={[{ id: "u1", name: "Ann" }]} activeCount={0} onApply={vi.fn()} />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Filter" }));
  fireEvent.click(screen.getByRole("button", { name: /add condition/i }));
  fireEvent.click(screen.getByLabelText("Condition 1 field"));
  fireEvent.click(screen.getByRole("option", { name: "Owner" }));
  fireEvent.click(screen.getByLabelText("Condition 1 value"));
  expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Me", "Ann"]);
});

it("shows a stored me condition as Me, not a raw token", () => {
  render(
    <LeadFilterBuilder
      users={[{ id: "u1", name: "Ann" }]}
      activeCount={1}
      onApply={vi.fn()}
      appliedCondition={{
        combinator: "and",
        conditions: [{ field: "ownerId", op: "eq", value: "me" }],
      }}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /Filter/ }));
  expect(screen.getByLabelText("Condition 1 value")).toHaveTextContent("Me");
});
