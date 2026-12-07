import { describe, expect, it } from "vitest";
import { getImapTest } from "./imap-test-helpers";
import { probeImapMailbox } from "./imapClient";
import type { ImapCredentials } from "./imapCredentials";

const test = getImapTest();

function credentials(over: Partial<ImapCredentials> = {}): ImapCredentials {
  return {
    username: test?.user ?? "imap1",
    password: test?.password ?? "imap-password",
    allowSelfSigned: true,
    port: test?.securePort ?? 31993,
    secure: true,
    ...over,
  };
}

describe.skipIf(test === null)("imap probe against a real server", () => {
  const signal = () => AbortSignal.timeout(20_000);

  it("lists folders and anchors uidvalidity and uidnext for role folders", async () => {
    const result = await probeImapMailbox(credentials(), test!.host, signal());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const folders = result.value.folders;
    const inbox = folders.find((f) => f.path === "INBOX");
    expect(inbox).toBeDefined();
    expect(inbox?.uidValidity).toBeGreaterThan(0);
    expect(inbox?.uidNext).toBeGreaterThanOrEqual(1);
  });

  it("rejects a wrong password with E_IMAP_001", async () => {
    const result = await probeImapMailbox(
      credentials({ password: "definitely-wrong" }),
      test!.host,
      signal(),
    );
    if (result.ok) throw new Error("expected a login failure");
    expect(result.error.id).toBe("E_IMAP_001");
  });

  it("rejects an unreachable server with E_IMAP_002", async () => {
    const result = await probeImapMailbox(credentials({ port: 33999 }), test!.host, signal());
    if (result.ok) throw new Error("expected a connection failure");
    expect(result.error.id).toBe("E_IMAP_002");
  });

  it("upgrades a STARTTLS connection on the plaintext port", async () => {
    const result = await probeImapMailbox(
      credentials({ port: test!.starttlsPort, secure: false }),
      test!.host,
      signal(),
    );
    expect(result.ok).toBe(true);
  });

  it("rejects an untrusted certificate unless allowSelfSigned is set", async () => {
    if (test!.caFile !== undefined) return;
    const result = await probeImapMailbox(
      credentials({ allowSelfSigned: false }),
      test!.host,
      signal(),
    );
    if (result.ok) throw new Error("expected a tls failure");
    expect(result.error.id).toBe("E_IMAP_002");
  });
});
