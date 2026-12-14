import { expect, it } from "vitest";
import { encryptToken } from "../crypto";
import { decryptImapCredentials, encryptImapCredentials } from "./imapCredentials";

const credentials = {
  username: "me@fastmail.com",
  password: "s3cret",
  allowSelfSigned: false,
  port: 993,
  secure: true,
};

it("round-trips imap credentials through the encrypted blob", () => {
  const packed = encryptImapCredentials(credentials);
  expect(decryptImapCredentials(packed)).toEqual({ ok: true, value: credentials });
});

it("keeps the raw password out of the ciphertext", () => {
  expect(encryptImapCredentials(credentials).toString("utf8")).not.toContain("s3cret");
});

it("returns E_IMAP_009 when the ciphertext is tampered with", () => {
  const packed = encryptImapCredentials(credentials);
  const last = packed[packed.length - 1];
  if (last === undefined) throw new Error("empty credential blob");
  packed[packed.length - 1] = last ^ 0xff;
  const result = decryptImapCredentials(packed);
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_009");
});

it("returns E_IMAP_009 when the blob holds another credential shape", () => {
  const packed = encryptToken(JSON.stringify({ clientId: "x", clientSecret: "y" }));
  const result = decryptImapCredentials(packed);
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_009");
});

it("returns E_IMAP_009 when the blob is not valid json", () => {
  const result = decryptImapCredentials(encryptToken("not json"));
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_009");
});
