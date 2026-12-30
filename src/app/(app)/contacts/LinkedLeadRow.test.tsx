// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { PersonLeadRow } from "@/features/leads/leadsForPerson";
import { LinkedLeadRow } from "./LinkedLeadRow";

afterEach(cleanup);

const lead = {
  id: "l1",
  title: "Acme upsell",
  archivedAt: null,
  convertedDealId: null,
} as PersonLeadRow;

it("marks an archived lead with the amber badge", () => {
  render(<LinkedLeadRow lead={{ ...lead, archivedAt: new Date("2026-11-18T10:00:00.000Z") }} />);
  expect(screen.getByText("Archived").className).toContain("bg-attention");
});

it("keeps a converted lead on the neutral badge, even once archived", () => {
  render(
    <LinkedLeadRow
      lead={{ ...lead, convertedDealId: "d1", archivedAt: new Date("2026-11-18T10:00:00.000Z") }}
    />,
  );
  expect(screen.getByText("Converted").className).toContain("bg-secondary");
  expect(screen.queryByText("Archived")).toBeNull();
});
