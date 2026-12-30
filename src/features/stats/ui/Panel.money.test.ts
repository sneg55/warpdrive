import { afterEach, expect, it, vi } from "vitest";
import { useGermanBrowserLocale } from "@/test/germanBrowser";
import { money } from "./Panel";

afterEach(() => {
  vi.restoreAllMocks();
});

it("writes dashboard money the same way in every browser language", () => {
  useGermanBrowserLocale();
  expect(money("5000.00", "USD")).toBe("$5,000");
});
