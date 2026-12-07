import { describe, expect, it } from "vitest";
import { INBOX_STRINGS } from "./inboxStrings";

describe("email page terminology", () => {
  it("names the page Email, matching the navigation entry and the tab title", () => {
    expect(INBOX_STRINGS.title).toBe("Email");
  });

  it("sends the reader back to Email rather than to an Inbox", () => {
    expect(INBOX_STRINGS.backToInbox).toBe("Back to email");
  });

  it("opens a conversation in Email from a record timeline", () => {
    expect(INBOX_STRINGS.openInInbox).toBe("Open in Email");
  });

  it("describes the Trash folder without naming a provider", () => {
    expect(INBOX_STRINGS.deleteConfirmBody).not.toMatch(/gmail/i);
    expect(INBOX_STRINGS.deleteConfirmBody).toMatch(/trash/i);
  });

  it("keeps the mailbox term when a conversation stays put after unlinking", () => {
    expect(INBOX_STRINGS.unlinkConfirmBody).not.toMatch(/inbox/i);
    expect(INBOX_STRINGS.unlinkConfirmBody).toMatch(/mailbox/i);
  });

  it("still names the inbox folder as a folder next to Sent, Drafts and Archive", async () => {
    const { FOLDER_LABELS } = await import("@/features/email/inboxFolders");
    expect(FOLDER_LABELS.inbox).toBe("Inbox");
  });
});

describe("empty account notice", () => {
  it("tells the reader where both kinds of mailbox are configured", () => {
    expect(INBOX_STRINGS.notConfiguredTitle).toMatch(/no mailboxes are connected/i);
    expect(INBOX_STRINGS.notConfiguredBody).toMatch(/email sync/i);
    expect(INBOX_STRINGS.notConfiguredBody).toMatch(/team mailboxes/i);
  });
});
