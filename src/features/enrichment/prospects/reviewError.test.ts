import { describe, expect, it } from "vitest";
import { ENRICHMENT_STRINGS } from "@/constants/enrichmentStrings";
import { reviewError } from "./reviewError";

const S = ENRICHMENT_STRINGS.prospects;

describe("reviewError", () => {
  it("keeps the stored queue error alongside partial results", () => {
    const text = reviewError(null, false, "error", "Your permission set doesn't allow x.");
    expect(text).toBe(`${S.revealFailed} Your permission set doesn't allow x.`);
  });

  it("falls back to the plain failure when the queue stored no text", () => {
    expect(reviewError(null, false, "error", null)).toBe(S.revealFailed);
  });

  it("prefers an apply error", () => {
    expect(reviewError("apply broke", false, "error", "x")).toBe("apply broke");
  });

  it("shows nothing for a finished queue", () => {
    expect(reviewError(null, false, "done", null)).toBeNull();
  });

  it("shows the plain failure once when the queue stored that same text", () => {
    expect(reviewError(null, false, "error", S.revealFailed)).toBe(S.revealFailed);
  });
});
