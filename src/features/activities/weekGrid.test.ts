import { expect, it } from "vitest";
import { weekDays } from "./weekGrid";

it("returns Monday-first seven days for a mid-week date", () => {
  const days = weekDays(new Date("2026-07-02T12:00:00Z"));
  expect(days).toHaveLength(7);
  expect(days[0]?.getUTCDay()).toBe(1);
  expect(days[6]?.getUTCDay()).toBe(0);
});
