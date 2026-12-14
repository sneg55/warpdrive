import { afterEach, describe, expect, it, vi } from "vitest";
import { fmtDate, fmtDateOnly } from "./dealListFormat";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("fmtDate", () => {
  it("renders the same instant on the calendar day of the given zone", () => {
    const iso = "2026-08-31T15:30:00Z";
    expect(fmtDate(iso, "Asia/Tokyo")).toBe("Sep 1, 2026");
    expect(fmtDate(iso, "America/New_York")).toBe("Aug 31, 2026");
  });

  it("renders an empty string for null", () => {
    expect(fmtDate(null, "UTC")).toBe("");
  });
});

describe("fmtDateOnly", () => {
  it.each([
    "Pacific/Kiritimati",
    "Pacific/Pago_Pago",
    "UTC",
  ])("keeps the stored calendar date in process zone %s", (zone) => {
    vi.stubEnv("TZ", zone);
    expect(fmtDateOnly("2026-09-01")).toBe("Sep 1, 2026");
  });

  it("renders an empty string for a missing or malformed value", () => {
    expect(fmtDateOnly(null)).toBe("");
    expect(fmtDateOnly("")).toBe("");
    expect(fmtDateOnly("2026-09")).toBe("");
  });
});
