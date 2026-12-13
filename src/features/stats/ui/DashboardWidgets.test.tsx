// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(cleanup);

const dashboardData = {
  dealPerformance: {
    added: { count: 4, value: "100.00" },
    won: { count: 2, value: "80.00" },
    lost: { count: 1, value: "20.00" },
    open: { count: 1, value: "0.00" },
  },
  winRate: 0.5,
  wonDealStats: {
    avgValue: "40.00",
    medianValue: "40.00",
    avgCycleDays: 3,
    medianCycleDays: 3,
  },
  wonTrend: [
    { month: "2026-01", count: 2, value: "80.00" },
    { month: "2026-02", count: 0, value: "0.00" },
  ],
  funnel: [
    {
      stageId: "s1",
      name: "Qualified",
      order: 0,
      reached: 10,
      conversion: 1,
      medianDaysInStage: null,
    },
  ],
  activities: { completed: 1, added: 1, scheduled: 0, undated: 0 },
  activitiesByType: [],
  lostReasons: [],
  stageSums: [],
  effectiveOwnerScope: { kind: "me" } as const,
};

vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    stats: {
      dashboard: {
        useQuery: () => ({ isLoading: false, isError: false, data: dashboardData }),
      },
      ownerOptions: { useQuery: () => ({ data: { users: [], teams: [] } }) },
    },
    goals: { list: { useQuery: () => ({ data: [] }) } },
    pipeline: { list: { useQuery: () => ({ data: [{ id: "p1", name: "Sales", stages: [] }] }) } },
  },
}));

import { resolveRangePreset } from "@/components/ui/rangePresets";
import { STRINGS } from "@/constants/strings";
import { Dashboard } from "./Dashboard";

describe("Performance page widgets", () => {
  it("renders the won-deal trend with its numbers in an accessible table", () => {
    render(<Dashboard today="2026-03-01" canViewOthers currency="USD" />);
    expect(
      screen.getByRole("table", { name: STRINGS.dashboard.trendTableCaption }),
    ).toBeInTheDocument();
    expect(screen.getByRole("row", { name: /Jan 2026/ })).toBeInTheDocument();
  });

  it("states the funnel's basis using the owner scope the server resolved", () => {
    render(<Dashboard today="2026-03-01" canViewOthers currency="USD" />);
    expect(screen.getByText(STRINGS.dashboard.funnelBasisMe)).toBeInTheDocument();
  });

  it("links the activities tile with the resolved owner scope and the dashboard range", () => {
    render(<Dashboard today="2026-03-01" canViewOthers currency="USD" />);
    const link = screen.getByRole("link", { name: new RegExp(STRINGS.dashboard.scoreActivities) });
    const url = new URL(link.getAttribute("href") ?? "", "http://x");
    const month = resolveRangePreset("this_month", new Date());
    expect(url.pathname).toBe("/activities/list");
    expect(url.searchParams.get("owner")).toBe("me");
    expect(url.searchParams.get("from")).toBe(month.from);
    expect(url.searchParams.get("to")).toBe(month.to);
    expect(url.searchParams.get("pipeline")).toBeNull();
  });
});
