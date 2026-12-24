import { describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { agenticConnectMessage } from "./agenticConnectMessages";
import { imapConnectMessage } from "./imapConnectMessages";

describe("connect messages for re-ided failures", () => {
  it("imap words a disabled feature, a dead session and a csrf failure", () => {
    expect(imapConnectMessage(ERROR_IDS.IMAP_DISABLED)).toBe("IMAP mailboxes are not enabled.");
    expect(imapConnectMessage("E_IMAP_019")).toContain("does not allow that mail server");
    expect(imapConnectMessage(ERROR_IDS.AUTH_SESSION_DEAD)).toContain("Reload");
    expect(imapConnectMessage(ERROR_IDS.AUTH_CSRF)).toContain("Reload");
  });

  it("imap renders a mailbox denial through the denial wording", () => {
    const body = imapConnectMessage({
      id: ERROR_IDS.PERM_DENIED,
      denial: { kind: "reason", reason: "mailbox_access" },
    });
    expect(body).toContain("You can't use this mailbox");
  });

  it("agentic words a disabled feature, a dead session and a csrf failure", () => {
    expect(agenticConnectMessage(ERROR_IDS.AINBOX_DISABLED)).toBe(
      "Connecting an agentic inbox is not enabled.",
    );
    expect(agenticConnectMessage(ERROR_IDS.AUTH_SESSION_DEAD)).toContain("Reload");
    expect(agenticConnectMessage(ERROR_IDS.AUTH_CSRF)).toContain("Reload");
  });
});
