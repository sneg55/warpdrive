import { expect, it, vi } from "vitest";
import { formatDateTime } from "./formatDateTime";

const INSTANT = "2026-12-07T22:26:13.000Z";
const STAMP = {
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
} as const;

it("formats in the zone it is given, whatever zone the process runs in", () => {
  expect(formatDateTime(INSTANT, "Europe/Rome", STAMP)).toBe("12/7/2026, 11:26:13 PM");
  expect(formatDateTime(INSTANT, "UTC", STAMP)).toBe("12/7/2026, 10:26:13 PM");
});

it("pins the locale, so a non-English browser cannot change the shape", () => {
  expect(formatDateTime(INSTANT, "Europe/Rome", { month: "short", day: "numeric" })).toBe("Dec 7");
});

it("accepts a Date as well as an ISO string", () => {
  expect(formatDateTime(new Date(INSTANT), "UTC", { day: "numeric" })).toBe("7");
});

it("reuses one formatter for repeated calls with the same zone and options", () => {
  const spy = vi.spyOn(Intl, "DateTimeFormat");
  const options = { weekday: "narrow", era: "short" } as const;
  formatDateTime(INSTANT, "Pacific/Chatham", options);
  formatDateTime("2027-01-01T00:00:00Z", "Pacific/Chatham", options);
  const built = spy.mock.calls.filter(([, o]) => o?.timeZone === "Pacific/Chatham");
  spy.mockRestore();
  expect(built).toHaveLength(1);
});

it("keeps toLocaleString defaults when the options name no date or time field", () => {
  expect(formatDateTime(INSTANT, "UTC", { timeZoneName: "short" })).toBe(
    new Date(INSTANT).toLocaleString("en-US", { timeZoneName: "short", timeZone: "UTC" }),
  );
});

it("renders an invalid date the way toLocaleString does", () => {
  expect(formatDateTime("not a date", "UTC", { month: "short" })).toBe("Invalid Date");
});
