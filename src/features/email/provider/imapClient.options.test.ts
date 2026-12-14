import { expect, it } from "vitest";
import { imapConnectionOptions } from "./imapClient";
import type { ImapCredentials } from "./imapCredentials";

function credentials(over: Partial<ImapCredentials> = {}): ImapCredentials {
  return {
    username: "team@example.com",
    password: "secret",
    allowSelfSigned: false,
    port: 143,
    secure: false,
    ...over,
  };
}

it("requires STARTTLS before credentials when implicit TLS is off", () => {
  const options = imapConnectionOptions(credentials(), "imap.example.com");
  expect(options).toMatchObject({ host: "imap.example.com", port: 143, secure: false });
  expect(options.doSTARTTLS).toBe(true);
});

it("uses direct TLS without negotiating STARTTLS when implicit TLS is on", () => {
  const options = imapConnectionOptions(
    credentials({ port: 993, secure: true }),
    "imap.example.com",
  );
  expect(options.secure).toBe(true);
  expect(options.doSTARTTLS).toBeUndefined();
});
