// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
});

afterEach(() => cleanup());

const useQuery = vi.fn((...args: unknown[]) => {
  void args;
  return { isLoading: true, isError: false, data: undefined };
});
const goalsQuery = vi.fn((...args: unknown[]) => {
  void args;
  return { data: [] };
});
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    stats: {
      dashboard: { useQuery: (input: unknown) => useQuery(input) },
      ownerOptions: {
        useQuery: () => ({
          data: {
            users: [
              { id: "u1", name: "Dana Scully", avatarUrl: null },
              { id: "u2", name: "Fox Mulder", avatarUrl: null },
            ],
            teams: [{ id: "t1", name: "West Coast" }],
          },
        }),
      },
    },
    goals: { list: { useQuery: (input: unknown) => goalsQuery(input) } },
    pipeline: {
      list: {
        useQuery: () => ({
          data: [
            { id: "p1", name: "Sales", stages: [] },
            { id: "p2", name: "Partners", stages: [] },
          ],
        }),
      },
    },
  },
}));

import { resolveRangePreset } from "@/components/ui/rangePresets";
import { RANGE_PRESET_LABELS } from "@/constants/rangePresets";
import { ViewerTimeZoneProvider } from "@/lib/useViewerZone";
import { localZone } from "@/test/localZone";
import { Dashboard } from "./Dashboard";

describe("Dashboard heading", () => {
  it("titles the screen 'Performance', not 'Dashboard'", () => {
    render(<Dashboard today="2026-03-01" canViewOthers currency="USD" />);
    expect(screen.getByRole("heading", { name: "Performance" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Dashboard" })).not.toBeInTheDocument();
  });
});

describe("Dashboard header section", () => {
  it("renders the given section right after the title", () => {
    render(
      <Dashboard
        today="2026-03-01"
        canViewOthers
        currency="USD"
        headerSection={<p>Extra tabs</p>}
      />,
    );
    expect(screen.getByRole("heading", { name: "Performance" }).nextElementSibling).toBe(
      screen.getByText("Extra tabs"),
    );
  });
});

describe("Dashboard timezone", () => {
  it("sends the browser zone so the server can count the viewer's local days", () => {
    render(<Dashboard today="2026-03-01" canViewOthers currency="USD" />);
    expect(useQuery).toHaveBeenLastCalledWith(
      expect.objectContaining({ timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
    );
  });
});

describe("Dashboard with a stored profile zone", () => {
  it("sends the profile zone and defaults to the month of the profile day", () => {
    render(
      <ViewerTimeZoneProvider value="Pacific/Kiritimati">
        <Dashboard today="2026-03-01" canViewOthers currency="USD" />
      </ViewerTimeZoneProvider>,
    );
    expect(useQuery).toHaveBeenLastCalledWith(
      expect.objectContaining({
        timeZone: "Pacific/Kiritimati",
        from: "2026-03-01",
        to: "2026-03-31",
      }),
    );
  });
});

describe("Dashboard date range", () => {
  it("defaults to the current month and updates the range when a date is picked", async () => {
    render(<Dashboard today="2026-03-01" canViewOthers currency="USD" />);
    expect(useQuery).toHaveBeenLastCalledWith(
      expect.objectContaining({ from: "2026-03-01", to: "2026-03-31" }),
    );
    fireEvent.click(screen.getByLabelText("Range start"));
    fireEvent.click((await screen.findAllByText("15"))[0]!);
    expect(useQuery).toHaveBeenLastCalledWith(
      expect.objectContaining({ from: expect.stringMatching(/-15$/) }),
    );
  });

  it("sets both ends of the range from a preset in either picker", () => {
    render(<Dashboard today="2026-03-01" canViewOthers currency="USD" />);
    fireEvent.click(screen.getByLabelText("Range end"));
    fireEvent.click(screen.getByRole("button", { name: RANGE_PRESET_LABELS.last_month }));
    expect(useQuery).toHaveBeenLastCalledWith(
      expect.objectContaining(resolveRangePreset("last_month", new Date())),
    );
  });
});

describe("Dashboard pipeline switcher", () => {
  it("defaults to 'All pipelines' (null pipelineId) and offers the option", () => {
    useQuery.mockClear();
    render(<Dashboard today="2026-03-01" canViewOthers currency="USD" />);
    expect(useQuery).toHaveBeenLastCalledWith(expect.objectContaining({ pipelineId: null }));

    fireEvent.click(screen.getByLabelText("Pipeline"));
    expect(screen.getByRole("option", { name: "All pipelines" })).toBeInTheDocument();
  });

  it("rescopes to a specific pipeline and back to 'All pipelines' without reload", () => {
    useQuery.mockClear();
    render(<Dashboard today="2026-03-01" canViewOthers currency="USD" />);

    fireEvent.click(screen.getByLabelText("Pipeline"));
    fireEvent.click(screen.getByRole("option", { name: "Partners" }));
    expect(useQuery).toHaveBeenLastCalledWith(expect.objectContaining({ pipelineId: "p2" }));

    fireEvent.click(screen.getByLabelText("Pipeline"));
    fireEvent.click(screen.getByRole("option", { name: "All pipelines" }));
    expect(useQuery).toHaveBeenLastCalledWith(expect.objectContaining({ pipelineId: null }));
  });
});

describe("Dashboard owner scope", () => {
  it("defaults to the viewer's own performance", () => {
    useQuery.mockClear();
    render(<Dashboard today="2026-03-01" canViewOthers currency="USD" />);
    expect(useQuery).toHaveBeenLastCalledWith(
      expect.objectContaining({ ownerScope: { kind: "me" } }),
    );
  });

  it("rescopes to one person", () => {
    useQuery.mockClear();
    render(<Dashboard today="2026-03-01" canViewOthers currency="USD" />);
    fireEvent.click(screen.getByLabelText("Owner"));
    fireEvent.click(screen.getByText("Fox Mulder"));
    expect(useQuery).toHaveBeenLastCalledWith(
      expect.objectContaining({ ownerScope: { kind: "user", userId: "u2" } }),
    );
  });

  it("scopes the goals to the person picked, not only the stats", () => {
    goalsQuery.mockClear();
    render(<Dashboard today="2026-03-01" canViewOthers currency="USD" />);
    expect(goalsQuery).toHaveBeenLastCalledWith({
      on: "2026-03-01",
      ownerScope: { kind: "me" },
      timeZone: localZone(),
    });
    fireEvent.click(screen.getByLabelText("Owner"));
    fireEvent.click(screen.getByText("Fox Mulder"));
    expect(goalsQuery).toHaveBeenLastCalledWith({
      on: "2026-03-01",
      ownerScope: { kind: "user", userId: "u2" },
      timeZone: localZone(),
    });
  });

  it("rescopes to one team", () => {
    useQuery.mockClear();
    render(<Dashboard today="2026-03-01" canViewOthers currency="USD" />);
    fireEvent.click(screen.getByLabelText("Owner"));
    fireEvent.click(screen.getByText("West Coast"));
    expect(useQuery).toHaveBeenLastCalledWith(
      expect.objectContaining({ ownerScope: { kind: "team", teamId: "t1" } }),
    );
  });

  it("rescopes to everyone", () => {
    useQuery.mockClear();
    render(<Dashboard today="2026-03-01" canViewOthers currency="USD" />);
    fireEvent.click(screen.getByLabelText("Owner"));
    fireEvent.click(screen.getByText("Everyone"));
    expect(useQuery).toHaveBeenLastCalledWith(
      expect.objectContaining({ ownerScope: { kind: "all" } }),
    );
  });

  it("leaves the picker disabled for a viewer who cannot view others", () => {
    render(<Dashboard today="2026-03-01" canViewOthers={false} currency="USD" />);
    expect(screen.getByLabelText("Owner")).toBeDisabled();
  });
});
