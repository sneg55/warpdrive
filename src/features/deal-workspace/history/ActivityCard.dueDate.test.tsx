// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CalendarActivity } from "@/features/activities/calendar";
import { ViewerTimeZoneProvider } from "@/lib/useViewerZone";
import { ActivityCard } from "./ActivityCard";

vi.mock("@/features/activities/actions", () => ({}));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("@/lib/trpc-client", () => ({ trpc: { useUtils: () => ({}) } }));
vi.mock("@/features/deal-workspace/DealActionErrorProvider", () => ({
  useDealActionError: () => vi.fn(),
}));

afterEach(cleanup);

const AT = new Date("2026-07-02T10:00:00Z");

function makeActivity(over: Partial<CalendarActivity>): CalendarActivity {
  return {
    id: "a1",
    subject: "Discovery call",
    dueAt: AT,
    allDay: false,
    durationMinutes: null,
    typeKey: "call",
    done: false,
    dealId: "d1",
    personId: null,
    orgId: null,
    ownerName: null,
    ...over,
  };
}

describe("ActivityCard due date", () => {
  const renderInUtc = (over: Partial<CalendarActivity>) =>
    render(
      <ViewerTimeZoneProvider value="UTC">
        <ActivityCard activity={makeActivity(over)} at={AT} />
      </ViewerTimeZoneProvider>,
    );

  it("shows the time of a timed activity, with the year", () => {
    renderInUtc({ allDay: false });
    expect(screen.getByTestId("activity-date").textContent).toBe("Jul 2, 2026, 10:00 AM");
  });

  it("shows only the day of an all-day activity", () => {
    renderInUtc({ allDay: true });
    expect(screen.getByTestId("activity-date").textContent).toBe("Jul 2, 2026");
  });
});
