import { describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { teamMailboxErrorText } from "./teamMailboxErrorText";

describe("teamMailboxErrorText", () => {
  it("explains a team mailbox admin denial", () => {
    expect(teamMailboxErrorText({ id: ERROR_IDS.PERM_TEAM_MAILBOX_ADMIN_REQUIRED })).toBe(
      "Only admins can manage team mailboxes. Check with your organization admin.",
    );
  });

  it("explains a denial that names its reason", () => {
    expect(
      teamMailboxErrorText({
        id: ERROR_IDS.PERM_DENIED,
        denial: { kind: "reason", reason: "mailbox_manager" },
      }),
    ).toBe("Only the mailbox owner can change its settings.");
  });

  it("keeps the bare id for other failures", () => {
    expect(teamMailboxErrorText({ id: "E_GMAIL_010" })).toBe("E_GMAIL_010");
  });
});
