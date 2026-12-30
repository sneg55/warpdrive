// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { composeDueAt } from "@/features/activities/activityTime";
import type { ContactActivityStats } from "@/features/contacts/activityStats";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

let stats: ContactActivityStats = {
  total: 0,
  done: 0,
  open: 0,
  byType: {},
  mostActiveUsers: [],
  lastActivityAt: null,
};

vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    contacts: { activityStats: { useQuery: () => ({ data: stats }) } },
  },
}));

import { ViewerTimeZoneProvider } from "@/lib/useViewerZone";
import { ContactOverviewSection } from "./ContactOverviewSection";

describe("ContactOverviewSection", () => {
  it("renders per-type counts, total, last activity and inactive days", () => {
    vi.useFakeTimers({ now: new Date("2026-07-07T10:00:00Z"), toFake: ["Date"] });
    stats = {
      total: 3,
      done: 2,
      open: 1,
      byType: { call: 2, meeting: 1 },
      mostActiveUsers: [
        { name: "Ann", count: 2 },
        { name: "Bob", count: 1 },
      ],
      lastActivityAt: new Date("2026-07-02T10:00:00Z"),
    };
    render(<ContactOverviewSection entityType="person" entityId="pe1" />);
    const section = within(screen.getByRole("region", { name: "Overview" }));
    expect(section.getByText("Total activities")).toBeInTheDocument();
    expect(section.getByText("3")).toBeInTheDocument();
    expect(section.getByText("Call")).toBeInTheDocument();
    expect(section.getByText("Meeting")).toBeInTheDocument();
    expect(section.getByText("Most active users")).toBeInTheDocument();
    expect(section.getByText("Ann (2), Bob (1)")).toBeInTheDocument();
    expect(section.getByText("Inactive")).toBeInTheDocument();
    expect(section.getByText(/\b5\b/)).toBeInTheDocument();
    vi.useRealTimers();
  });

  it("shows an empty last-activity when nothing is logged", () => {
    stats = {
      total: 0,
      done: 0,
      open: 0,
      byType: {},
      mostActiveUsers: [],
      lastActivityAt: null,
    };
    render(<ContactOverviewSection entityType="person" entityId="pe1" />);
    const section = within(screen.getByRole("region", { name: "Overview" }));
    expect(section.getByText("Last activity")).toBeInTheDocument();
    expect(section.getAllByText("-").length).toBeGreaterThan(0);
  });

  it("shows the last activity on the day it was entered in the profile zone, whatever the process zone", () => {
    vi.stubEnv("TZ", "America/Los_Angeles");
    stats = {
      total: 1,
      done: 0,
      open: 1,
      byType: {},
      mostActiveUsers: [],
      lastActivityAt: new Date(composeDueAt("2026-08-31", "", "UTC").iso as string),
    };
    render(
      <ViewerTimeZoneProvider value="UTC">
        <ContactOverviewSection entityType="person" entityId="pe1" />
      </ViewerTimeZoneProvider>,
    );
    const section = within(screen.getByRole("region", { name: "Overview" }));
    expect(section.getByText("Aug 31, 2026")).toBeInTheDocument();
  });
});
