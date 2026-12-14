import { EventEmitter } from "node:events";
import type { ImapFlow } from "imapflow";
import { expect, it, vi } from "vitest";
import { connectClient } from "./imapClient";
import type { ImapCredentials } from "./imapCredentials";

const credentials: ImapCredentials = {
  username: "team@example.com",
  password: "secret",
  allowSelfSigned: false,
  port: 143,
  secure: false,
};

it("registers an error handler so socket errors cannot become uncaught exceptions", () => {
  const emitter = new EventEmitter();
  const reported = vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    connectClient(credentials, "imap.example.com", () => emitter as unknown as ImapFlow);
    expect(emitter.listenerCount("error")).toBe(1);
    const socketError = Object.assign(new Error("socket reset"), { code: "ECONNRESET" });
    expect(() => emitter.emit("error", socketError)).not.toThrow();
    expect(reported).toHaveBeenCalledWith("[imap] connection error", { code: "ECONNRESET" });
  } finally {
    reported.mockRestore();
  }
});
