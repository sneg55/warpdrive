// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    identity: { assignableUsers: { useQuery: () => ({ data: [{ id: "u1", name: "Ann" }] }) } },
    labels: {
      listByTarget: { useQuery: () => ({ data: [] }) },
      appliedNames: { useQuery: () => ({ data: [] }) },
    },
  },
}));

import { ContactFilterBuilder } from "./ContactFilterBuilder";
import { PERSON_FILTER_CONFIG } from "./contactFilterConfig";
import { PERSON_FILTER_LABELS } from "./contactFilterRows";

afterEach(cleanup);

it("lists Me first in the owner value picker", () => {
  render(
    <ContactFilterBuilder
      config={PERSON_FILTER_CONFIG}
      fieldLabels={PERSON_FILTER_LABELS}
      activeCount={0}
      onApply={vi.fn()}
    />,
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
    <ContactFilterBuilder
      config={PERSON_FILTER_CONFIG}
      fieldLabels={PERSON_FILTER_LABELS}
      activeCount={1}
      onApply={vi.fn()}
      appliedDefinition={{
        combinator: "and",
        conditions: [{ field: "ownerId", op: "eq", value: "me" }],
      }}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /Filter/ }));
  expect(screen.getByLabelText("Condition 1 value")).toHaveTextContent("Me");
});
