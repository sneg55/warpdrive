import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveDisplayZone } from "./displayZone";
import { FALLBACK_ZONE, resolveTimeZone } from "./localDayRange";

const RealDateTimeFormat = Intl.DateTimeFormat;

function rejectZone(rejected: string): void {
  vi.spyOn(Intl, "DateTimeFormat").mockImplementation(function (
    this: unknown,
    locales?: Intl.LocalesArgument,
    options?: Intl.DateTimeFormatOptions,
  ) {
    if (options?.timeZone === rejected) throw new RangeError(`Invalid time zone: ${rejected}`);
    return new RealDateTimeFormat(locales, options);
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("resolveDisplayZone", () => {
  it("returns an accepted zone unchanged", () => {
    expect(resolveDisplayZone("Asia/Tokyo")).toBe("Asia/Tokyo");
  });

  it("does not rewrite a legacy id to its primary alias", () => {
    rejectZone("Europe/Kyiv");
    expect(resolveDisplayZone("Europe/Kiev")).toBe("Europe/Kiev");
  });

  it("falls back for an id the platform rejects", () => {
    expect(resolveDisplayZone("Mars/Olympus_Mons")).toBe(FALLBACK_ZONE);
  });

  it("falls back for empty, null and undefined", () => {
    expect(resolveDisplayZone("")).toBe(FALLBACK_ZONE);
    expect(resolveDisplayZone(null)).toBe(FALLBACK_ZONE);
    expect(resolveDisplayZone(undefined)).toBe(FALLBACK_ZONE);
  });
});

describe("resolveTimeZone", () => {
  it("still rewrites a legacy id to its primary alias", () => {
    expect(resolveTimeZone("Europe/Kiev")).toBe("Europe/Kyiv");
  });
});
