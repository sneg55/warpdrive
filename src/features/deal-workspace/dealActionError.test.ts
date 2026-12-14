import { describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { dealActionErrorContent } from "./dealActionError";

describe("dealActionErrorContent", () => {
  it("names deal.edit_any when a non-owner is refused, and points to the org admin", () => {
    const { title, body } = dealActionErrorContent({
      id: ERROR_IDS.PERM_DENIED,
      denial: { kind: "flag", flag: "deal.edit_any" },
    });
    expect(title).toBe("You don't have permission");
    expect(body).toBe(
      "Your permission set doesn't allow editing deals owned by other people (deal.edit_any). Check with your organization admin, who can change your permission set.",
    );
  });

  it("no longer claims only the deal owner can make a change", () => {
    expect(dealActionErrorContent(ERROR_IDS.PERM_DENIED).body).not.toMatch(/deal owner/i);
  });

  it("explains a stale compare-and-swap as a concurrent change", () => {
    const { body } = dealActionErrorContent(ERROR_IDS.DEAL_PRECONDITION);
    expect(body).toMatch(/changed/i);
  });

  it("explains a missing required lost reason", () => {
    const { title, body } = dealActionErrorContent(ERROR_IDS.DEAL_LOST_REASON_MISSING);
    expect(title).toMatch(/lost reason/i);
    expect(body).toMatch(/pick a lost reason/i);
  });

  it("explains an archived or unknown lost reason", () => {
    const { body } = dealActionErrorContent(ERROR_IDS.DEAL_LOST_REASON_INVALID);
    expect(body).toMatch(/no longer available/i);
  });

  it("explains a dead session as needing re-auth", () => {
    const { body } = dealActionErrorContent(ERROR_IDS.AUTH_SESSION_DEAD);
    expect(body).toMatch(/sign in|session/i);
  });

  it("falls back to a generic message for an unknown id", () => {
    const { title, body } = dealActionErrorContent("E_SOMETHING_UNKNOWN");
    expect(title.length).toBeGreaterThan(0);
    expect(body.length).toBeGreaterThan(0);
  });

  it("falls back to a generic message when no id is given", () => {
    const { body } = dealActionErrorContent();
    expect(body.length).toBeGreaterThan(0);
  });
});
