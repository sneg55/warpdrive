import { describe, expect, it } from "vitest";
import { raw, SEED_MESSAGES } from "./seedDovecot";

describe("dovecot seed", () => {
  it("seeds exactly the three folders the live suites read", () => {
    expect(SEED_MESSAGES.map((m) => m.folder)).toEqual(["INBOX", "Sent", "Trash"]);
  });

  it("uses stable message ids so re-seeding is idempotent", () => {
    const ids = SEED_MESSAGES.map((m) => m.messageId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^seed-[a-z]+@warpdrive\.local$/);
  });

  it("builds a parseable message carrying its own Message-ID", () => {
    const message = SEED_MESSAGES[0];
    if (message === undefined) throw new Error("no seed message");
    const built = raw(message).toString("utf8");
    expect(built).toContain(`Message-ID: <${message.messageId}>`);
    expect(built).toContain(`Subject: ${message.subject}`);
    expect(built).toContain(`From: ${message.from}`);
    expect(built.split("\r\n\r\n")[1]).toBe(message.body);
  });
});
