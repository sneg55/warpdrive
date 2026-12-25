import { describe, expect, it, vi } from "vitest";
import { doNotTrackEnabled, isTelemetryFreePath, telemetryEnabled } from "./telemetryConfig";

describe("isTelemetryFreePath", () => {
  it.each(["/book/x", "/booking/x"])("is true for %s", (path) => {
    expect(isTelemetryFreePath(path)).toBe(true);
  });
  it.each(["/deals", "/bookings", "/activities/book/x", "/"])("is false for %s", (path) => {
    expect(isTelemetryFreePath(path)).toBe(false);
  });
});

describe("telemetryEnabled", () => {
  it("is true with key, host, and not disabled", () => {
    expect(telemetryEnabled({ key: "k", host: "https://h", disabled: false })).toBe(true);
  });
  it("is false when disabled, or key/host empty", () => {
    expect(telemetryEnabled({ key: "k", host: "https://h", disabled: true })).toBe(false);
    expect(telemetryEnabled({ key: "", host: "https://h", disabled: false })).toBe(false);
    expect(telemetryEnabled({ key: "k", host: "", disabled: false })).toBe(false);
  });
});

describe("doNotTrackEnabled", () => {
  it("reflects navigator.doNotTrack === '1'", () => {
    vi.stubGlobal("navigator", { doNotTrack: "1" });
    expect(doNotTrackEnabled()).toBe(true);
    vi.stubGlobal("navigator", { doNotTrack: "0" });
    expect(doNotTrackEnabled()).toBe(false);
  });
});
