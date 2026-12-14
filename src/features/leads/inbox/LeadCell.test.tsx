// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LeadRow } from "../leadRepo";
import { LEAD_COLUMNS, type LeadColumn } from "./columns";

vi.mock("@/lib/trpc-client", () => ({
  trpc: { labels: { listByTarget: { useQuery: () => ({ data: [] }) } } },
}));

import { LeadCell } from "./LeadCell";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

function col(key: string): LeadColumn {
  const found = LEAD_COLUMNS.find((c) => c.key === key);
  if (found === undefined) throw new Error(`no such column: ${key}`);
  return found;
}

function row(nextActivityAt: string | null): LeadRow {
  return {
    id: "l1",
    title: "Lead",
    value: null,
    labels: [],
    sourceOrigin: "manually_created",
    personName: null,
    orgName: null,
    ownerName: null,
    nextActivityAt,
    createdAt: "2026-01-01T00:00:00.000Z",
    archivedAt: null,
    updatedAt: "2026-01-01T00:00:00.000Z",
    convertedDealId: null,
    customFields: {},
  } as unknown as LeadRow;
}

describe("LeadCell nextActivity clock (F5-16)", () => {
  const overdue = "2020-01-01T00:00:00.000Z";

  it("renders a neutral (non-overdue) baseline when the clock is not yet set (null)", () => {
    const { container } = render(
      <LeadCell
        column={col("nextActivity")}
        row={row(overdue)}
        now={null}
        currency="USD"
        viewerZone="UTC"
        browserZone="UTC"
      />,
    );
    expect(container.querySelector(".text-destructive")).toBeNull();
    expect(container.textContent).not.toBe("");
  });

  it("applies the overdue color once the client clock is set", () => {
    const { container } = render(
      <LeadCell
        column={col("nextActivity")}
        row={row(overdue)}
        now={new Date("2026-06-01T00:00:00.000Z")}
        currency="USD"
        viewerZone="UTC"
        browserZone="UTC"
      />,
    );
    expect(container.querySelector(".text-destructive")).not.toBeNull();
  });
});

describe("LeadCell nextActivity zones", () => {
  it("labels and flags overdue by the browser calendar day, not the stored profile zone", () => {
    vi.stubEnv("TZ", "Asia/Tokyo");
    const dueAt = "2026-06-01T20:00:00.000Z";
    const { container } = render(
      <LeadCell
        column={col("nextActivity")}
        row={row(dueAt)}
        now={new Date("2026-06-02T16:00:00.000Z")}
        currency="USD"
        viewerZone="UTC"
        browserZone="Asia/Tokyo"
      />,
    );
    expect(container).toHaveTextContent("Jun 2, 2026");
    expect(container.querySelector(".text-destructive")).not.toBeNull();
  });

  it("labels createdAt in the stored profile zone", () => {
    const { container } = render(
      <LeadCell
        column={col("createdAt")}
        row={{ ...row(null), createdAt: "2026-06-01T20:00:00.000Z" } as unknown as LeadRow}
        now={null}
        currency="USD"
        viewerZone="UTC"
        browserZone="Asia/Tokyo"
      />,
    );
    expect(container).toHaveTextContent("Jun 1, 2026");
  });
});
