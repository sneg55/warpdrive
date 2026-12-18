import { describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { stageEditMessage } from "./stageEditMessages";

describe("stageEditMessage", () => {
  it("names the missing flag for a permission denial", () => {
    const text = stageEditMessage({
      id: ERROR_IDS.PERM_DENIED,
      denial: { kind: "flag", flag: "pipeline.manage" },
    });
    expect(text).toContain("pipeline.manage");
  });

  it("falls back to the generic text for a denial without a reason", () => {
    expect(stageEditMessage({ id: ERROR_IDS.PERM_DENIED })).toContain("permission");
  });

  it("words the session expiry for a CSRF failure", () => {
    expect(stageEditMessage({ id: ERROR_IDS.AUTH_CSRF })).toContain("session expired");
  });

  it("returns the id when nothing words it", () => {
    expect(stageEditMessage(ERROR_IDS.UI_ERROR_UNIDENTIFIED)).toBe(ERROR_IDS.UI_ERROR_UNIDENTIFIED);
  });
});
