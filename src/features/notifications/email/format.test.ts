import { describe, expect, it } from "vitest";
import { excerptOf, formatDue, oneLine } from "./format";

describe("formatDue", () => {
  it("formats a timed due date in the recipient's timezone and names the zone", () => {
    expect(formatDue(new Date("2026-12-08T14:00:00Z"), false, "Europe/Berlin")).toBe(
      "Tue, Dec 8, 2026, 3:00 PM (Europe/Berlin)",
    );
  });

  it("shows the day a Berlin creator picked to a recipient in New York", () => {
    expect(formatDue(new Date("2026-12-07T23:00:00Z"), true, "America/New_York")).toBe(
      "Tue, Dec 8, 2026 (all day)",
    );
  });

  it("shows the day a Berlin creator picked to a recipient with no timezone", () => {
    expect(formatDue(new Date("2026-12-07T23:00:00Z"), true, null)).toBe(
      "Tue, Dec 8, 2026 (all day)",
    );
  });

  it("shows the day a Los Angeles creator picked to a recipient in Berlin", () => {
    expect(formatDue(new Date("2026-12-08T08:00:00Z"), true, "Europe/Berlin")).toBe(
      "Tue, Dec 8, 2026 (all day)",
    );
  });

  it("falls back to UTC when the stored timezone is not a real zone", () => {
    expect(formatDue(new Date("2026-12-08T14:00:00Z"), false, "Not/AZone")).toBe(
      "Tue, Dec 8, 2026, 2:00 PM (UTC)",
    );
  });

  it("falls back to UTC when the recipient has no timezone", () => {
    expect(formatDue(new Date("2026-12-08T14:00:00Z"), false, null)).toBe(
      "Tue, Dec 8, 2026, 2:00 PM (UTC)",
    );
  });
});

describe("oneLine", () => {
  it("collapses newlines and runs of whitespace into single spaces", () => {
    expect(oneLine("Intro\r\n  with\tAcme ", 100)).toBe("Intro with Acme");
  });

  it("caps the length with an ellipsis", () => {
    expect(oneLine("a".repeat(20), 10)).toBe(`${"a".repeat(9)}…`);
  });
});

describe("excerptOf", () => {
  it("rewrites mention tokens to @Name", () => {
    expect(excerptOf("hi @[Jane Doe](0b9f3c1e-6d2a-4c3b-9a8e-1f2d3c4b5a69) see this")).toBe(
      "hi @Jane Doe see this",
    );
  });

  it("truncates long text to 280 characters", () => {
    const out = excerptOf("word ".repeat(100));
    expect(out.length).toBe(280);
    expect(out.endsWith("…")).toBe(true);
  });
});
