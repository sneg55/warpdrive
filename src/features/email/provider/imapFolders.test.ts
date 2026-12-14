import { describe, expect, it } from "vitest";
import { type ListedImapFolder, resolveImapFolderRoles } from "./imapFolders";

function list(rows: Array<[string, ...string[]]>): ListedImapFolder[] {
  return rows.map(([name, ...attributes]) => ({ name, attributes }));
}

describe("resolveImapFolderRoles", () => {
  it("fixes INBOX to its RFC 3501 name regardless of what the server lists", () => {
    const roles = resolveImapFolderRoles(list([["INBOX"], ["Sent", "\\Sent"]]));
    expect(roles.inbox).toBe("INBOX");
  });

  it("resolves sent and trash from SPECIAL-USE attributes", () => {
    const roles = resolveImapFolderRoles(
      list([["INBOX"], ["Mailbox/Sent Items", "\\Sent"], ["Old Trash", "\\Trash"]]),
    );
    expect(roles.sent).toBe("Mailbox/Sent Items");
    expect(roles.trash).toBe("Old Trash");
  });

  it("prefers SPECIAL-USE over a name fallback", () => {
    const roles = resolveImapFolderRoles(
      list([["INBOX"], ["Archive/Sent"], ["Work/Sent", "\\Sent"]]),
    );
    expect(roles.sent).toBe("Work/Sent");
  });

  it("falls back to the folder name when no SPECIAL-USE is present", () => {
    const roles = resolveImapFolderRoles(list([["INBOX"], ["Sent Messages"], ["Deleted"]]));
    expect(roles.sent).toBe("Sent Messages");
    expect(roles.trash).toBe("Deleted");
  });

  it("matches the name fallback case-insensitively on the last path segment", () => {
    const roles = resolveImapFolderRoles(list([["INBOX"], ["work/sent"], ["Personal/Bin"]]));
    expect(roles.sent).toBe("work/sent");
    expect(roles.trash).toBe("Personal/Bin");
  });

  it("leaves a role null when the server has no folder for it", () => {
    const roles = resolveImapFolderRoles(list([["INBOX"]]));
    expect(roles.sent).toBeNull();
    expect(roles.trash).toBeNull();
  });

  it("takes the first SPECIAL-USE folder when several claim the role", () => {
    const roles = resolveImapFolderRoles(
      list([["INBOX"], ["Second Sent", "\\Sent"], ["First Sent", "\\Sent"]]),
    );
    expect(roles.sent).toBe("Second Sent");
  });
});
