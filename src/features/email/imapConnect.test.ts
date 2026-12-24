import { afterEach, beforeEach, expect, test, vi } from "vitest";

const connectImapMailbox = vi.hoisted(() => vi.fn());
const reconnectImapMailbox = vi.hoisted(() => vi.fn());
vi.mock("./imapConnectCore", () => ({ connectImapMailbox, reconnectImapMailbox }));
vi.mock("@/features/identity/actions/shared", () => ({
  guardCsrf: () => Promise.resolve({ ok: true, value: true }),
}));
vi.mock("@/server/trpc/context", () => ({
  createContext: () => Promise.resolve({ actor: { id: "u1" }, db: {} }),
}));

const server = { kind: "personal", host: "imap.example.com", password: "pw" };

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("IMAP_ENABLED", "true");
  vi.stubEnv("IMAP_ALLOWED_HOSTS", "*.example.com");
  for (const core of [connectImapMailbox, reconnectImapMailbox]) {
    core.mockReset();
    core.mockResolvedValue({ ok: true, value: { accountId: "a1" } });
  }
});
afterEach(() => {
  vi.unstubAllEnvs();
});

test("connecting applies the deployment's host allow-list", async () => {
  const { connectImapMailboxAction } = await import("./imapConnect");
  await connectImapMailboxAction("csrf", { ...server, address: "me@example.com" });
  expect(connectImapMailbox.mock.calls[0]?.[1]).toMatchObject({ allowedHosts: ["*.example.com"] });
});

test("reconnecting applies the deployment's host allow-list", async () => {
  const { reconnectImapMailboxAction } = await import("./imapConnect");
  await reconnectImapMailboxAction("csrf", {
    ...server,
    accountId: "11111111-1111-4111-8111-111111111111",
  });
  expect(reconnectImapMailbox.mock.calls[0]?.[1]).toMatchObject({
    allowedHosts: ["*.example.com"],
  });
});
