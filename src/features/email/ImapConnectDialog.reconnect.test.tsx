// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ImapConnectDialog, type ImapReconnectTarget } from "./ImapConnectDialog";

const connect = vi.hoisted(() => vi.fn());
const reconnect = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("./imapConnect", () => ({
  connectImapMailboxAction: connect,
  reconnectImapMailboxAction: reconnect,
}));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));

afterEach(cleanup);
beforeEach(() => {
  connect.mockReset();
  reconnect.mockReset();
  refresh.mockReset();
});

const target: ImapReconnectTarget = {
  accountId: "a",
  address: "sales@example.com",
  host: "mail.acme.com",
  port: 2993,
  secure: false,
  smtpHost: "relay.acme.com",
  smtpPort: 2587,
  smtpSecure: false,
  allowSelfSigned: true,
};

it("prefills the stored endpoint and forwards it on a password-only reconnect", async () => {
  reconnect.mockResolvedValue({ ok: true, value: { accountId: "a" } });
  render(<ImapConnectDialog open onOpenChange={vi.fn()} kind="team" reconnectTarget={target} />);

  const imap = screen.getByRole("group", { name: "IMAP" });
  const smtp = screen.getByRole("group", { name: "SMTP" });
  expect(within(imap).getByLabelText("Hostname")).toHaveValue("mail.acme.com");
  expect(within(imap).getByLabelText("Port")).toHaveValue("2993");
  expect(within(smtp).getByLabelText("Hostname")).toHaveValue("relay.acme.com");
  expect(within(smtp).getByLabelText("Port")).toHaveValue("2587");
  expect(screen.getByLabelText("Allow self-signed certificates")).toBeChecked();
  expect(screen.getByRole("combobox", { name: "IMAP connection security" })).toHaveTextContent(
    "STARTTLS",
  );
  expect(screen.getByRole("combobox", { name: "SMTP connection security" })).toHaveTextContent(
    "STARTTLS",
  );

  await userEvent.type(screen.getByLabelText("Password"), "fresh");
  await userEvent.click(screen.getByRole("button", { name: "Reconnect" }));

  expect(reconnect).toHaveBeenCalledWith("csrf", {
    kind: "team",
    host: "mail.acme.com",
    port: 2993,
    secure: false,
    smtpSecure: false,
    smtpHost: "relay.acme.com",
    smtpPort: 2587,
    password: "fresh",
    allowSelfSigned: true,
    accountId: "a",
  });
});
