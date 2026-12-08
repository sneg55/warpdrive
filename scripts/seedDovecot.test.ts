import { describe, expect, it, vi } from "vitest";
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

describe("dovecot seed transient failure retry", () => {
  function refused(): Error {
    const e = new Error("connect ECONNREFUSED 127.0.0.1:31993");
    (e as { code?: string }).code = "ECONNREFUSED";
    return e;
  }

  interface ImapAuthFailure extends Error {
    authenticationFailed: boolean;
    serverResponseCode: string;
  }

  function authFailure(serverResponseCode: string): ImapAuthFailure {
    const e = new Error("Command failed") as ImapAuthFailure;
    e.authenticationFailed = true;
    e.serverResponseCode = serverResponseCode;
    return e;
  }

  it("retries a refused connection and succeeds once the server comes up", async () => {
    const { retryTransient } = await import("./seedDovecot");
    const run = vi
      .fn()
      .mockRejectedValueOnce(refused())
      .mockRejectedValueOnce(refused())
      .mockResolvedValue("seeded");
    const result = await retryTransient(run, { attempts: 5, delayMs: 0 });
    expect(result).toBe("seeded");
    expect(run).toHaveBeenCalledTimes(3);
  });

  it("retries a temporary authentication failure until the server accepts the credential", async () => {
    const { retryTransient } = await import("./seedDovecot");
    const run = vi
      .fn()
      .mockRejectedValueOnce(authFailure("UNAVAILABLE"))
      .mockResolvedValue("seeded");
    await expect(retryTransient(run, { attempts: 5, delayMs: 0 })).resolves.toBe("seeded");
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("fails immediately when the server rejects the credential", async () => {
    const { retryTransient } = await import("./seedDovecot");
    const run = vi.fn().mockRejectedValue(authFailure("AUTHENTICATIONFAILED"));
    await expect(retryTransient(run, { attempts: 5, delayMs: 0 })).rejects.toThrow(
      "Command failed",
    );
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("fails immediately on an error that is not transient", async () => {
    const { retryTransient } = await import("./seedDovecot");
    const run = vi.fn().mockRejectedValue(new Error("authentication failed"));
    await expect(retryTransient(run, { attempts: 5, delayMs: 0 })).rejects.toThrow(
      "authentication failed",
    );
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("gives up after the configured attempts and rethrows the last error", async () => {
    const { retryTransient } = await import("./seedDovecot");
    const run = vi.fn().mockRejectedValue(refused());
    await expect(retryTransient(run, { attempts: 3, delayMs: 0 })).rejects.toThrow("ECONNREFUSED");
    expect(run).toHaveBeenCalledTimes(3);
  });
});
