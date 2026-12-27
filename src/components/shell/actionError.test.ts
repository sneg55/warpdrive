import { describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { BULK_OWNER_FAILURE } from "@/features/deals/bulkOwnerCopy";
import { actionErrorContent } from "./actionError";

describe("actionErrorContent", () => {
  it("falls back to the generic copy for an unmapped id", () => {
    expect(actionErrorContent(ERROR_IDS.UI_ERROR_UNIDENTIFIED).title).toBe(
      "Couldn't complete that action",
    );
  });

  it("names team mailbox membership when a thread link is refused", () => {
    const content = actionErrorContent(ERROR_IDS.PERM_TEAM_MAILBOX_MEMBER_REQUIRED);
    expect(content.title).toBe("You don't have permission");
    expect(content.body).toMatch(/members of this team mailbox/i);
  });

  it("names the admin requirement for managing team mailboxes", () => {
    const content = actionErrorContent(ERROR_IDS.PERM_TEAM_MAILBOX_ADMIN_REQUIRED);
    expect(content.title).toBe("You don't have permission");
    expect(content.body).toMatch(/Only admins can manage team mailboxes/);
  });

  it("tells the user to create a pipeline when convert has no target", () => {
    const content = actionErrorContent(ERROR_IDS.LEAD_CONVERT_NO_PIPELINE);
    expect(content.title).not.toBe("Couldn't complete that action");
    expect(content.body).toMatch(/pipeline/i);
  });

  it("tells the user which part of a rejected filter to fix", () => {
    const content = actionErrorContent(ERROR_IDS.DEAL_FILTER_INVALID);
    expect(content.title).not.toBe("Couldn't complete that action");
    expect(content.body).toMatch(/condition/i);
  });

  it("tells the user a lead was already converted", () => {
    const content = actionErrorContent(ERROR_IDS.LEAD_ALREADY_CONVERTED);
    expect(content.title).not.toBe("Couldn't complete that action");
    expect(content.body).toMatch(/deal/i);
  });

  it("explains a stale build instead of the generic copy", () => {
    const content = actionErrorContent(ERROR_IDS.UI_STALE_BUILD);
    expect(content.title).not.toBe("Couldn't complete that action");
    expect(content.body).toMatch(/reload/i);
  });

  it("tells the user the outcome is unconfirmed when the request never answered", () => {
    const content = actionErrorContent(ERROR_IDS.UI_ACTION_UNCONFIRMED);
    expect(content.title).not.toBe("Couldn't complete that action");
    expect(content.title).toMatch(/confirm/i);
  });

  it("tells a partial owner change apart from one that changed nothing", () => {
    const partial = actionErrorContent(ERROR_IDS.DEAL_BULK_OWNER_PARTIAL);
    const none = actionErrorContent(ERROR_IDS.DEAL_BULK_OWNER_NONE);
    expect(partial.body).toContain("The rest now belong to the new owner");
    expect(none.title).toBe("No deal changed owner");
    expect(none.body).not.toContain("The rest");
  });

  it("explains an owner change refused because the new owner was deactivated", () => {
    const content = actionErrorContent(ERROR_IDS.USER_NOT_FOUND, BULK_OWNER_FAILURE);
    expect(content.body).toMatch(/no longer active, so no deal changed owner/);
  });

  it("names the missing flag for a permission denial", () => {
    const content = actionErrorContent({
      id: ERROR_IDS.PERM_DENIED,
      denial: { kind: "flag", flag: "pipeline.manage" },
    });
    expect(content.title).toBe("You don't have permission");
    expect(content.body).toContain("(pipeline.manage)");
    expect(content.body).toContain("Check with your organization admin");
  });

  it("explains a failed CSRF check as an expired session", () => {
    expect(actionErrorContent(ERROR_IDS.AUTH_CSRF).title).toBe("Your session expired");
  });
});
