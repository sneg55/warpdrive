import { afterEach, describe, expect, it, vi } from "vitest";
import { probeHealth, readHealth } from "./healthProbe";

describe("readHealth", () => {
  it("reads a 200 from the app as up", () => {
    expect(readHealth(200, "application/json")).toBe("up");
  });

  it("reads a rate-limited answer as up because the app itself replied", () => {
    expect(readHealth(429, "application/json")).toBe("up");
  });

  it("reads the app's own JSON 503 for a down database as up, not a restart", () => {
    expect(readHealth(503, "application/json; charset=utf-8")).toBe("up");
  });

  it.each([502, 503, 504])("reads a bare proxy %i as restarting", (status) => {
    expect(readHealth(status, null)).toBe("restarting");
  });

  it("reads an ingress HTML 503 as restarting", () => {
    expect(readHealth(503, "text/html")).toBe("restarting");
  });

  it("reads a plain 500 from the app as up", () => {
    expect(readHealth(500, "text/plain")).toBe("up");
  });
});

describe("probeHealth", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reads a network failure as unreachable so an offline laptop never sees the restart notice", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(probeHealth(AbortSignal.timeout(1_000))).resolves.toBe("unreachable");
  });

  it("asks the health endpoint without a cached answer", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 502 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(probeHealth(AbortSignal.timeout(1_000))).resolves.toBe("restarting");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/health",
      expect.objectContaining({ cache: "no-store" }),
    );
  });
});
