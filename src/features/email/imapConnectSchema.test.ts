import { expect, it } from "vitest";
import { defaultSmtpHost, imapConnectSchema, imapReconnectSchema } from "./imapConnectSchema";

const ACCOUNT_ID = "3f0c9f1e-6d4a-4c5b-9e2a-1b2c3d4e5f60";

const personal = {
  kind: "personal",
  host: "IMAP.Fastmail.com ",
  address: " Me@fastmail.com ",
  password: "pw",
} as const;

it("normalizes host and address and resolves defaults for a personal connect", () => {
  const result = imapConnectSchema.safeParse(personal);
  expect(result.success).toBe(true);
  if (!result.success) return;
  expect(result.data).toEqual({
    kind: "personal",
    host: "imap.fastmail.com",
    port: 993,
    secure: true,
    smtpSecure: true,
    smtpHost: "smtp.fastmail.com",
    smtpPort: 465,
    address: "me@fastmail.com",
    username: "me@fastmail.com",
    password: "pw",
    allowSelfSigned: false,
    displayName: null,
    backfillDays: 0,
  });
});

it("resolves port 143 when implicit TLS is off", () => {
  const result = imapConnectSchema.safeParse({ ...personal, secure: false });
  expect(result.success).toBe(true);
  if (!result.success) return;
  expect(result.data.port).toBe(143);
});

it("keeps an explicit port", () => {
  const result = imapConnectSchema.safeParse({ ...personal, port: 2993 });
  expect(result.success).toBe(true);
  if (!result.success) return;
  expect(result.data.port).toBe(2993);
});

it("resolves the team display name from the address and the backfill window", () => {
  const result = imapConnectSchema.safeParse({
    kind: "team",
    host: "imap.example.com",
    address: "sales@example.com",
    password: "pw",
    displayName: "Sales",
    backfillDays: 30,
  });
  expect(result.success).toBe(true);
  if (!result.success) return;
  expect(result.data.displayName).toBe("Sales");
  expect(result.data.backfillDays).toBe(30);
  expect(result.data.username).toBe("sales@example.com");
});

it("defaults the team display name to the address and backfill to zero", () => {
  const result = imapConnectSchema.safeParse({
    kind: "team",
    host: "imap.example.com",
    address: "sales@example.com",
    password: "pw",
  });
  expect(result.success).toBe(true);
  if (!result.success) return;
  expect(result.data.displayName).toBe("sales@example.com");
  expect(result.data.backfillDays).toBe(0);
});

it("keeps an explicit username distinct from the address", () => {
  const result = imapConnectSchema.safeParse({ ...personal, username: "other@fastmail.com" });
  expect(result.success).toBe(true);
  if (!result.success) return;
  expect(result.data.username).toBe("other@fastmail.com");
});

it("rejects a host that carries a port", () => {
  const result = imapConnectSchema.safeParse({ ...personal, host: "imap.example.com:993" });
  expect(result.success).toBe(false);
});

it("rejects a host with a space", () => {
  const result = imapConnectSchema.safeParse({ ...personal, host: "imap .example.com" });
  expect(result.success).toBe(false);
});

it("accepts an ipv6 host", () => {
  const result = imapConnectSchema.safeParse({ ...personal, host: "::1" });
  expect(result.success).toBe(true);
  if (!result.success) return;
  expect(result.data.host).toBe("::1");
});

it("rejects an invalid address", () => {
  const result = imapConnectSchema.safeParse({ ...personal, address: "nope" });
  expect(result.success).toBe(false);
});

it("rejects out-of-range ports", () => {
  expect(imapConnectSchema.safeParse({ ...personal, port: 0 }).success).toBe(false);
  expect(imapConnectSchema.safeParse({ ...personal, port: 65536 }).success).toBe(false);
});

it("rejects an unknown kind", () => {
  const result = imapConnectSchema.safeParse({ ...personal, kind: "shared" });
  expect(result.success).toBe(false);
});

it("rejects an empty password", () => {
  const result = imapConnectSchema.safeParse({ ...personal, password: "" });
  expect(result.success).toBe(false);
});

it("resolves reconnect defaults and leaves the username to the core", () => {
  const result = imapReconnectSchema.safeParse({
    kind: "personal",
    accountId: ACCOUNT_ID,
    host: "IMAP.Example.com",
    password: "fresh",
  });
  expect(result.success).toBe(true);
  if (!result.success) return;
  expect(result.data).toEqual({
    kind: "personal",
    accountId: ACCOUNT_ID,
    host: "imap.example.com",
    port: 993,
    secure: true,
    smtpSecure: true,
    smtpHost: "smtp.example.com",
    smtpPort: 465,
    username: null,
    password: "fresh",
    allowSelfSigned: false,
  });
});

it("resolves a reconnect port and self-signed opt-in", () => {
  const result = imapReconnectSchema.safeParse({
    kind: "team",
    accountId: ACCOUNT_ID,
    host: "imap.example.com",
    secure: false,
    allowSelfSigned: true,
    password: "fresh",
  });
  expect(result.success).toBe(true);
  if (!result.success) return;
  expect(result.data.port).toBe(143);
  expect(result.data.allowSelfSigned).toBe(true);
});

it("rejects a reconnect for a non-uuid account", () => {
  const result = imapReconnectSchema.safeParse({
    kind: "team",
    accountId: "nope",
    host: "imap.example.com",
    password: "fresh",
  });
  expect(result.success).toBe(false);
});

it("derives the submission host from the imap host by convention", () => {
  expect(defaultSmtpHost("imap.fastmail.com")).toBe("smtp.fastmail.com");
  expect(defaultSmtpHost("mail.example.com")).toBe("mail.example.com");
});

it("resolves the submission port from the STARTTLS choice", () => {
  const result = imapConnectSchema.safeParse({ ...personal, secure: false });
  expect(result.success).toBe(true);
  if (!result.success) return;
  expect(result.data.smtpPort).toBe(587);
});

it("keeps an explicit submission endpoint", () => {
  const result = imapConnectSchema.safeParse({
    ...personal,
    smtpHost: "relay.example.com",
    smtpPort: 2525,
  });
  expect(result.success).toBe(true);
  if (!result.success) return;
  expect(result.data.smtpHost).toBe("relay.example.com");
  expect(result.data.smtpPort).toBe(2525);
});

it("keeps SMTP security independent from IMAP security", () => {
  const result = imapConnectSchema.safeParse({ ...personal, secure: true, smtpSecure: false });
  expect(result.success).toBe(true);
  if (!result.success) return;
  expect(result.data.secure).toBe(true);
  expect(result.data.smtpSecure).toBe(false);
  expect(result.data.smtpPort).toBe(587);
});
