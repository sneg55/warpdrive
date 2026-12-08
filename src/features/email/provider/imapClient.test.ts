import { ImapFlow } from "imapflow";
import { describe, expect, it } from "vitest";
import { getImapTest } from "./imap-test-helpers";
import { openImapSession, probeImapMailbox } from "./imapClient";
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

  it("names a rejected certificate separately from an unreachable server", async () => {
    if (test!.caFile !== undefined) return;
    const result = await probeImapMailbox(
      credentials({ allowSelfSigned: false }),
      test!.host,
      signal(),
    );
    if (result.ok) throw new Error("expected a tls failure");
    expect(result.error.id).toBe("E_IMAP_013");
  });

  it("fetches new sources without marking them seen", async () => {
    const setup = new ImapFlow({
      host: test!.host,
      port: test!.securePort,
      secure: true,
      auth: { user: test!.user, pass: test!.password },
      tls: { rejectUnauthorized: false },
      logger: false,
    });
    await setup.connect();
    try {
      const raw = Buffer.from(
        [
          "From: sender@example.com",
          "To: team@example.com",
          "Subject: peek check",
          "Date: Mon, 07 Apr 2025 10:00:00 +0000",
          "Message-ID: <peek-check@example.com>",
          "",
          "body",
        ].join("\r\n"),
        "utf8",
      );
      const appended = await setup.append("INBOX", raw);
      const opened = await setup.mailboxOpen("INBOX", { readOnly: true });
      const uid =
        typeof appended === "object" && appended.uid !== undefined
          ? appended.uid
          : opened.uidNext - 1;

      const session = await openImapSession(credentials(), test!.host, signal());
      expect(session.ok).toBe(true);
      if (!session.ok) return;
      try {
        const page = await session.value.fetchSince("INBOX", uid - 1, 5, signal());
        expect(page.ok && page.value.some((m) => m.uid === uid)).toBe(true);
      } finally {
        await session.value.logout(signal());
      }

      let flags: Set<string> = new Set();
      for await (const msg of setup.fetch(`${uid}`, { uid: true, flags: true }, { uid: true })) {
        flags = msg.flags ?? flags;
        break;
      }
      expect(flags.has("\\Seen")).toBe(false);
    } finally {
      await setup.logout();
    }
  });
});

describe.skipIf(test === null)("seeded mailbox content", () => {
  it("has the seeded inbox, sent and trash messages the live suites expect", async () => {
    const session = await openImapSession(credentials(), test!.host, AbortSignal.timeout(20_000));
    expect(session.ok).toBe(true);
    if (!session.ok) return;
    try {
      const expected: [string, string][] = [
        ["INBOX", "seed-inbox@warpdrive.local"],
        ["Sent", "seed-sent@warpdrive.local"],
        ["Trash", "seed-trash@warpdrive.local"],
      ];
      for (const [folder, messageId] of expected) {
        const found = await session.value.searchByMessageId(
          folder,
          `<${messageId}>`,
          AbortSignal.timeout(20_000),
        );
        expect(found.ok && found.value.length > 0, `${folder} ${messageId}`).toBe(true);
      }
    } finally {
      await session.value.logout(AbortSignal.timeout(20_000));
    }
  });
});
