import { describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { SAVE_ERROR_MESSAGE } from "./constants";
import { saveErrorMessage } from "./saveError";

describe("saveErrorMessage", () => {
  it("explains a permission denial instead of the generic message", () => {
    expect(saveErrorMessage(ERROR_IDS.PERM_DENIED)).toMatch(/permission/i);
    expect(saveErrorMessage(ERROR_IDS.PERM_DENIED)).not.toBe(SAVE_ERROR_MESSAGE);
  });

  it("explains an expired session for auth failures", () => {
    expect(saveErrorMessage(ERROR_IDS.AUTH_SESSION_DEAD)).toMatch(/session|sign in/i);
  });

  it("falls back to the generic message for unknown or absent error ids", () => {
    expect(saveErrorMessage(ERROR_IDS.UI_ERROR_UNIDENTIFIED)).toBe(SAVE_ERROR_MESSAGE);
    expect(saveErrorMessage(undefined)).toBe(SAVE_ERROR_MESSAGE);
  });

  it("names the missing flag when the denial carries one", () => {
    expect(
      saveErrorMessage({
        id: ERROR_IDS.PERM_DENIED,
        denial: { kind: "flag", flag: "contact.edit_any" },
      }),
    ).toContain("(contact.edit_any)");
  });

  it("explains a failed CSRF check as an expired session", () => {
    expect(saveErrorMessage(ERROR_IDS.AUTH_CSRF)).toMatch(/session|refresh/i);
  });
});
