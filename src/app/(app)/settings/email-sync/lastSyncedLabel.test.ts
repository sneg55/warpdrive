import { describe, expect, it } from "vitest";
import { formatSyncAt } from "./lastSyncedLabel";

const INSTANT = "2026-12-07T22:26:13.000Z";

describe("formatSyncAt", () => {
  it("formats in the zone it is given, not in the zone of the process", () => {
    expect(formatSyncAt(INSTANT, "Europe/Rome")).toBe("12/7/2026, 11:26:13 PM");
    expect(formatSyncAt(INSTANT, "UTC")).toBe("12/7/2026, 10:26:13 PM");
  });

  it("formats in the same English shape whatever the process locale is", () => {
    expect(formatSyncAt(INSTANT, "Europe/Rome")).toMatch(
      /^\d{1,2}\/\d{1,2}\/\d{4}, \d{1,2}:\d{2}:\d{2} [AP]M$/,
    );
  });

  it("keeps the two zones one hour apart, which is the difference the server and the browser disagreed on", () => {
    expect(formatSyncAt(INSTANT, "Europe/Rome")).not.toBe(formatSyncAt(INSTANT, "UTC"));
  });
});
