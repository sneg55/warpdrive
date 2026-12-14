import { expect, it } from "vitest";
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
