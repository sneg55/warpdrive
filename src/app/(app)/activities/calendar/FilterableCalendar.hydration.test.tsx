// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CalendarActivity } from "@/features/activities/calendar";
import { type CalendarViewName, selectWindow } from "@/features/activities/calendarView";
import { HOUR_HEIGHT_PX } from "@/features/activities/weekAgenda";
import { type HydratedPage, hydratePage } from "@/test/hydrationMismatch";

const { editActivityAction } = vi.hoisted(() => ({ editActivityAction: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  unstable_isUnrecognizedActionError: () => false,
}));
vi.mock("@/features/activities/actions", () => ({ editActivityAction }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("@/features/activities/useInvalidateActivityLists", () => ({
  useInvalidateActivityLists: () => () => Promise.resolve(),
}));
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    activities: { listTypes: { useQuery: () => ({ data: [] }) } },
    identity: { assignableUsers: { useQuery: () => ({ data: [] }) } },
  },
}));
vi.mock("./CalendarFilterBar", () => ({ CalendarFilterBar: () => null }));

import { drag, mk, rectOf } from "./calendarDragTestHelpers";
import { FilterableCalendar } from "./FilterableCalendar";

let page: HydratedPage | null = null;

beforeEach(() => {
  editActivityAction.mockResolvedValue({ ok: true, value: { id: "a1" } });
});
afterEach(() => {
  page?.close();
  page = null;
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const WEDNESDAY_ISO = "2026-12-30";
const NEW_YORK = "America/New_York";
const AUCKLAND = "Pacific/Auckland";
const EVENING_IN_NEW_YORK = new Date("2026-12-31T03:00:00Z");

function open(
  view: CalendarViewName,
  clientZone: string,
  activities: Partial<CalendarActivity>[],
  now = EVENING_IN_NEW_YORK,
): HydratedPage {
  const { days, range } = selectWindow(view, WEDNESDAY_ISO);
  const loaded = activities
    .map((a) => mk({ id: a.subject, ...a }))
    .filter((a) => a.dueAt >= range.from && a.dueAt <= range.to);
  const tree = (
    <FilterableCalendar
      view={view}
      anchorIso={WEDNESDAY_ISO}
      dayIsos={days.map((d) => d.toISOString().slice(0, 10))}
      activities={loaded}
    />
  );
  page = hydratePage(tree, { serverZone: "UTC", clientZone, serverNow: now, clientNow: now });
  return page;
}

function drawnIn(container: HTMLElement, column: string, subject: string) {
  const day = within(container).getByRole("group", { name: column });
  const block = within(day).getByRole("button", { name: subject }).parentElement;
  return block?.style.top;
}

const rowTop = (hour: number) => `${hour * HOUR_HEIGHT_PX}px`;

const MONDAY = "Monday 28 December 2026";
const WEDNESDAY = "Wednesday 30 December 2026";
const THURSDAY = "Thursday 31 December 2026";
const SUNDAY = "Sunday 3 January 2027";

const WEEK_CASES = [
  [NEW_YORK, "a meeting at 10:00", "2026-12-30T15:00:00Z", WEDNESDAY, 10],
  [NEW_YORK, "a late meeting that is Thursday in UTC", "2026-12-31T03:30:00Z", WEDNESDAY, 22.5],
  [NEW_YORK, "the last hour of the week", "2027-01-04T04:00:00Z", SUNDAY, 23],
  [AUCKLAND, "a meeting at 10:00", "2026-12-29T21:00:00Z", WEDNESDAY, 10],
  [AUCKLAND, "an early meeting that is Wednesday in UTC", "2026-12-30T11:30:00Z", THURSDAY, 0.5],
  [AUCKLAND, "the first hour of the week", "2026-12-27T11:00:00Z", MONDAY, 0],
] as const;

describe("a week rendered by a server in UTC", () => {
  it.each(WEEK_CASES)("in %s draws %s in its own row and day", (zone, _what, due, day, hour) => {
    const { container, errors } = open("week", zone, [{ subject: "Intro", dueAt: new Date(due) }]);

    expect(drawnIn(container, day, "Intro")).toBe(rowTop(hour));
    expect(within(container).getAllByRole("button", { name: "Intro" })).toHaveLength(1);
    expect(errors).toEqual([]);
  });

  it("never shows a block in the server's place first", () => {
    const { html, container } = open("week", NEW_YORK, [
      { subject: "Intro", dueAt: new Date("2026-12-30T15:00:00Z") },
      { subject: "Holiday", dueAt: new Date("2026-12-30T05:00:00Z"), allDay: true },
    ]);

    expect(html).toContain("Wed 30");
    expect(html).not.toContain("Intro");
    expect(html).not.toContain("Holiday");
    expect(container).toHaveTextContent("Intro");
  });

  it.each([
    [NEW_YORK, "2026-12-30T05:00:00Z"],
    [AUCKLAND, "2026-12-29T11:00:00Z"],
  ])("in %s puts an all-day activity in its own day", (zone, midnight) => {
    const { container, errors } = open("week", zone, [
      { subject: "Holiday", dueAt: new Date(midnight), allDay: true, durationMinutes: null },
    ]);

    const lane = within(container).getByRole("group", { name: `All day, ${WEDNESDAY}` });
    expect(within(lane).getByRole("button", { name: "Holiday" })).toBeInTheDocument();
    expect(errors).toEqual([]);
  });

  it("does not call an all-day activity late while its day lasts for the visitor", () => {
    const day = { dueAt: new Date("2026-12-30T05:00:00Z"), allDay: true, durationMinutes: null };
    const { container } = open("week", NEW_YORK, [{ subject: "Holiday", ...day }]);

    expect(within(container).getByRole("button", { name: "Holiday" })).toHaveClass("bg-muted");
  });

  it("opens at the visitor's first activity of the week", () => {
    const { container } = open("week", NEW_YORK, [
      { subject: "Early", dueAt: new Date("2026-12-30T11:00:00Z") },
    ]);

    const scroller = container.querySelector("[data-agenda-scroll]");
    expect(scroller?.scrollTop).toBe(6 * HOUR_HEIGHT_PX);
  });

  it("saves the row a block is dropped in", async () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(rectOf);
    const { container } = open("week", NEW_YORK, [
      { subject: "Intro", dueAt: new Date("2026-12-30T19:00:00Z") },
    ]);
    const drawnAt = Number.parseFloat(drawnIn(container, WEDNESDAY, "Intro") ?? "");

    const block = within(container).getByRole("button", { name: "Intro" });
    await drag(block, 0, 18 * HOUR_HEIGHT_PX - drawnAt);

    expect(editActivityAction).toHaveBeenCalledWith(
      { id: "Intro", dueAt: "2026-12-30T23:00:00.000Z", allDay: false },
      "csrf",
    );
  });
});

describe("a month rendered by a server in UTC", () => {
  it.each([
    [NEW_YORK, "2026-12-31T03:30:00Z", "2026-12-30"],
    [AUCKLAND, "2026-12-30T11:30:00Z", "2026-12-31"],
  ])("in %s puts an activity near midnight in its own day", (zone, due, day) => {
    const { html, container, errors } = open("month", zone, [
      { subject: "Intro", dueAt: new Date(due) },
    ]);

    expect(within(container).getByTestId(`cell-${day}`)).toHaveTextContent("Intro");
    expect(container.textContent?.match(/Intro/g)).toHaveLength(1);
    expect(html).not.toContain("Intro");
    expect(errors).toEqual([]);
  });

  it("lists an activity that runs past the visitor's midnight on both days", () => {
    const { container } = open("month", NEW_YORK, [
      { subject: "Late call", dueAt: new Date("2026-12-31T04:00:00Z"), durationMinutes: 120 },
    ]);

    expect(within(container).getByTestId("cell-2026-12-30")).toHaveTextContent("Late call");
    expect(within(container).getByTestId("cell-2026-12-31")).toHaveTextContent("Late call");
  });

  it.each([
    [NEW_YORK, "2026-12-30"],
    [AUCKLAND, "2026-12-31"],
  ])("in %s marks today and links to it", (zone, today) => {
    const earlier = { subject: "Earlier", dueAt: new Date("2026-12-15T12:00:00Z") };
    const { container, errors } = open("month", zone, [earlier]);
    const marked = container.querySelectorAll('[data-today="true"]');

    expect([...marked].map((cell) => cell.getAttribute("data-testid"))).toEqual([`cell-${today}`]);
    expect(within(container).getByRole("link", { name: "Today" })).toHaveAttribute(
      "href",
      `/activities/calendar?view=month&d=${today}`,
    );
    expect(errors).toEqual([]);
  });
});
