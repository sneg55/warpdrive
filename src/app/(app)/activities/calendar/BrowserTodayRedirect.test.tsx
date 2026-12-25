// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { type CalendarViewName, selectWindow } from "@/features/activities/calendarView";
import { type HydratedPage, hydratePage } from "@/test/hydrationMismatch";

const { replace, query } = vi.hoisted(() => ({ replace: vi.fn(), query: { current: "" } }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => "/activities/calendar",
  useSearchParams: () => new URLSearchParams(query.current),
}));

import { BrowserTodayRedirect } from "./BrowserTodayRedirect";

const SUNDAY_EVENING_IN_NEW_YORK = new Date("2026-07-13T01:00:00Z");
let page: HydratedPage | null = null;

beforeEach(() => {
  query.current = "";
});
afterEach(() => {
  page?.close();
  page = null;
  replace.mockReset();
  vi.unstubAllEnvs();
});

function openIn(
  clientZone: string,
  view: CalendarViewName = "week",
  now = SUNDAY_EVENING_IN_NEW_YORK,
): HydratedPage {
  const anchorIso = now.toISOString().slice(0, 10);
  const { days } = selectWindow(view, anchorIso);
  const dayIsos = days.map((d) => d.toISOString().slice(0, 10));
  page = hydratePage(<BrowserTodayRedirect view={view} anchorIso={anchorIso} dayIsos={dayIsos} />, {
    serverZone: "UTC",
    clientZone,
    serverNow: now,
    clientNow: now,
  });
  return page;
}

it("replaces the URL with the browser's day when the server picked next week", () => {
  const { errors } = openIn("America/New_York");

  expect(replace).toHaveBeenCalledExactlyOnceWith("/activities/calendar?d=2026-07-12", {
    scroll: false,
  });
  expect(errors).toEqual([]);
});

it("keeps the other parameters", () => {
  query.current = "view=week&activity=a1";
  openIn("America/New_York");

  expect(replace.mock.calls[0]?.[0]).toBe(
    "/activities/calendar?view=week&activity=a1&d=2026-07-12",
  );
});

it("opens the browser's month although the server's month grid also shows that day", () => {
  openIn("Asia/Tokyo", "month", new Date("2026-12-31T20:00:00Z"));
  expect(replace).toHaveBeenCalledExactlyOnceWith("/activities/calendar?d=2027-01-01", {
    scroll: false,
  });
});

it.each<[string, string, CalendarViewName]>([
  ["the week is already the browser's", "Europe/Berlin", "week"],
  ["the month is already the browser's", "America/New_York", "month"],
])("leaves the URL alone when %s", (_, zone, view) => {
  openIn(zone, view);
  expect(replace).not.toHaveBeenCalled();
});
