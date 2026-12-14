// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ImapConnectDialog } from "./ImapConnectDialog";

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

it("personal connect prefills the address and submits resolved defaults", async () => {
  connect.mockResolvedValue({ ok: true, value: { accountId: "a" } });
  render(
    <ImapConnectDialog
      open
      onOpenChange={vi.fn()}
      kind="personal"
      reconnectTarget={null}
      defaultAddress="me@fastmail.com"
    />,
  );
  expect(screen.getByLabelText("Mailbox address")).toHaveValue("me@fastmail.com");
  await userEvent.type(imapField("Hostname"), "IMAP.Fastmail.com");
  await userEvent.type(screen.getByLabelText("Password"), "pw");
  await userEvent.click(screen.getByRole("button", { name: "Connect" }));
  expect(connect).toHaveBeenCalledWith("csrf", {
    kind: "personal",
    host: "IMAP.Fastmail.com",
    secure: true,
    smtpSecure: true,
    address: "me@fastmail.com",
    password: "pw",
    allowSelfSigned: false,
  });
  expect(refresh).toHaveBeenCalledTimes(1);
});

it("sends port, username and self-signed opt-in when the user sets them", async () => {
  connect.mockResolvedValue({ ok: true, value: { accountId: "a" } });
  render(<ImapConnectDialog open onOpenChange={vi.fn()} kind="personal" reconnectTarget={null} />);
  await userEvent.type(imapField("Hostname"), "imap.example.com");
  await userEvent.type(imapField("Port"), "2993");
  await userEvent.type(screen.getByLabelText("Mailbox address"), "me@example.com");
  await userEvent.type(screen.getByLabelText("Username"), "other@example.com");
  await userEvent.type(screen.getByLabelText("Password"), "pw");
  await userEvent.click(screen.getByLabelText("Allow self-signed certificates"));
  await userEvent.click(screen.getByRole("button", { name: "Connect" }));
  expect(connect).toHaveBeenCalledWith("csrf", {
    kind: "personal",
    host: "imap.example.com",
    port: 2993,
    secure: true,
    smtpSecure: true,
    address: "me@example.com",
    username: "other@example.com",
    password: "pw",
    allowSelfSigned: true,
  });
});

function chooseSecurity(label: string, option: string): void {
  fireEvent.click(screen.getByRole("combobox", { name: label }));
  fireEvent.click(screen.getByRole("option", { name: option }));
}

function imapField(label: string): HTMLElement {
  return within(screen.getByRole("group", { name: "IMAP" })).getByLabelText(label);
}

it("can switch IMAP and SMTP security independently", async () => {
  connect.mockResolvedValue({ ok: true, value: { accountId: "a" } });
  render(<ImapConnectDialog open onOpenChange={vi.fn()} kind="personal" reconnectTarget={null} />);
  await userEvent.type(imapField("Hostname"), "imap.example.com");
  await userEvent.type(screen.getByLabelText("Mailbox address"), "me@example.com");
  await userEvent.type(screen.getByLabelText("Password"), "pw");
  chooseSecurity("IMAP connection security", "SSL/TLS");
  chooseSecurity("SMTP connection security", "STARTTLS");
  await userEvent.click(screen.getByRole("button", { name: "Connect" }));
  expect(connect).toHaveBeenCalledWith("csrf", {
    kind: "personal",
    host: "imap.example.com",
    secure: true,
    smtpSecure: false,
    address: "me@example.com",
    password: "pw",
    allowSelfSigned: false,
  });
});

it("can use STARTTLS for IMAP while keeping SMTP on SSL/TLS", async () => {
  connect.mockResolvedValue({ ok: true, value: { accountId: "a" } });
  render(<ImapConnectDialog open onOpenChange={vi.fn()} kind="personal" reconnectTarget={null} />);
  await userEvent.type(imapField("Hostname"), "imap.example.com");
  await userEvent.type(screen.getByLabelText("Mailbox address"), "me@example.com");
  await userEvent.type(screen.getByLabelText("Password"), "pw");
  chooseSecurity("IMAP connection security", "STARTTLS");
  chooseSecurity("SMTP connection security", "SSL/TLS");
  await userEvent.click(screen.getByRole("button", { name: "Connect" }));
  expect(connect).toHaveBeenCalledWith("csrf", {
    kind: "personal",
    host: "imap.example.com",
    secure: false,
    smtpSecure: true,
    address: "me@example.com",
    password: "pw",
    allowSelfSigned: false,
  });
});

it("team connect submits the display name and backfill window", async () => {
  connect.mockResolvedValue({ ok: true, value: { accountId: "a" } });
  render(<ImapConnectDialog open onOpenChange={vi.fn()} kind="team" reconnectTarget={null} />);
  expect(screen.getByLabelText("Display name")).toBeInTheDocument();
  expect(screen.getByRole("combobox", { name: "Import history" })).toBeInTheDocument();
  await userEvent.type(imapField("Hostname"), "imap.example.com");
  await userEvent.type(screen.getByLabelText("Mailbox address"), "sales@example.com");
  await userEvent.type(screen.getByLabelText("Display name"), "Sales");
  await userEvent.type(screen.getByLabelText("Password"), "pw");
  await userEvent.click(screen.getByRole("button", { name: "Connect" }));
  expect(connect).toHaveBeenCalledWith("csrf", {
    kind: "team",
    host: "imap.example.com",
    secure: true,
    smtpSecure: true,
    address: "sales@example.com",
    password: "pw",
    allowSelfSigned: false,
    displayName: "Sales",
    backfillDays: 90,
  });
});

it("reconnect mode fixes the account, prefills the host and asks only for credentials", async () => {
  reconnect.mockResolvedValue({ ok: true, value: { accountId: "a" } });
  render(
    <ImapConnectDialog
      open
      onOpenChange={vi.fn()}
      kind="team"
      reconnectTarget={{ accountId: "a", address: "sales@example.com", host: "imap.example.com" }}
    />,
  );
  expect(screen.queryByLabelText("Mailbox address")).not.toBeInTheDocument();
  expect(imapField("Hostname")).toHaveValue("imap.example.com");
  await userEvent.type(screen.getByLabelText("Password"), "fresh");
  await userEvent.click(screen.getByRole("button", { name: "Reconnect" }));
  expect(reconnect).toHaveBeenCalledWith("csrf", {
    kind: "team",
    accountId: "a",
    host: "imap.example.com",
    secure: true,
    smtpSecure: true,
    password: "fresh",
    allowSelfSigned: false,
  });
});

it("shows the server error text", async () => {
  connect.mockResolvedValue({ ok: false, error: { id: "E_IMAP_001" } });
  render(<ImapConnectDialog open onOpenChange={vi.fn()} kind="personal" reconnectTarget={null} />);
  await userEvent.type(imapField("Hostname"), "imap.example.com");
  await userEvent.type(screen.getByLabelText("Mailbox address"), "me@example.com");
  await userEvent.type(screen.getByLabelText("Password"), "pw");
  await userEvent.click(screen.getByRole("button", { name: "Connect" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "The mail server rejected the username or password.",
  );
});

it("explains a missing STARTTLS without suggesting the self-signed option", async () => {
  connect.mockResolvedValue({ ok: false, error: { id: "E_IMAP_017" } });
  render(<ImapConnectDialog open onOpenChange={vi.fn()} kind="personal" reconnectTarget={null} />);
  await userEvent.type(imapField("Hostname"), "imap.example.com");
  await userEvent.type(screen.getByLabelText("Mailbox address"), "me@example.com");
  await userEvent.type(screen.getByLabelText("Password"), "pw");
  await userEvent.click(screen.getByRole("button", { name: "Connect" }));
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("does not offer STARTTLS");
  expect(alert).not.toHaveTextContent(/self-signed/i);
});

it("tells the admin to enable the self-signed option when the certificate is rejected", async () => {
  connect.mockResolvedValue({ ok: false, error: { id: "E_IMAP_013" } });
  render(
    <ImapConnectDialog
      open
      onOpenChange={vi.fn()}
      kind="personal"
      reconnectTarget={null}
      defaultAddress="me@fastmail.com"
    />,
  );
  await userEvent.type(imapField("Hostname"), "imap.example.com");
  await userEvent.type(screen.getByLabelText("Password"), "pw");
  await userEvent.click(screen.getByRole("button", { name: "Connect" }));
  expect(
    await screen.findByText(/private certificate, enable the self-signed option/i),
  ).toBeInTheDocument();
});

it("shows a visible label for the TLS, self-signed and history controls", () => {
  render(
    <ImapConnectDialog
      open
      onOpenChange={vi.fn()}
      kind="team"
      reconnectTarget={null}
      defaultAddress="sales@example.com"
    />,
  );
  expect(
    within(screen.getByRole("group", { name: "IMAP" })).getByText("Connection security"),
  ).toBeVisible();
  expect(screen.getByRole("combobox", { name: "IMAP connection security" })).toBeVisible();
  expect(screen.getByRole("combobox", { name: "SMTP connection security" })).toBeVisible();
  expect(screen.getByText("Allow self-signed certificates")).toBeVisible();
  expect(screen.getByText("Import history")).toBeVisible();
  expect(screen.getByText("Display name")).toBeVisible();
});

it("ties each visible label to its control so clicking the text works", async () => {
  render(
    <ImapConnectDialog
      open
      onOpenChange={vi.fn()}
      kind="personal"
      reconnectTarget={null}
      defaultAddress="me@example.com"
    />,
  );
  const imap = screen.getByRole("combobox", { name: "IMAP connection security" });
  expect(imap).toHaveTextContent("SSL/TLS");
  chooseSecurity("IMAP connection security", "STARTTLS");
  expect(imap).toHaveTextContent("STARTTLS");
  const selfSigned = screen.getByLabelText("Allow self-signed certificates");
  expect(selfSigned).not.toBeChecked();
  await userEvent.click(screen.getByText("Allow self-signed certificates"));
  expect(selfSigned).toBeChecked();
});

it("contains the credentials in a form", () => {
  render(
    <ImapConnectDialog
      open
      onOpenChange={vi.fn()}
      kind="personal"
      reconnectTarget={null}
      defaultAddress="me@example.com"
    />,
  );
  expect(screen.getByLabelText("Password").closest("form")).not.toBeNull();
});

it("groups IMAP and SMTP settings into separate labelled groups", () => {
  render(
    <ImapConnectDialog
      open
      onOpenChange={vi.fn()}
      kind="personal"
      reconnectTarget={null}
      defaultAddress="me@example.com"
    />,
  );
  const imap = screen.getByRole("group", { name: "IMAP" });
  expect(within(imap).getByLabelText("Hostname")).toBeVisible();
  expect(within(imap).getByRole("combobox", { name: "IMAP connection security" })).toBeVisible();
  const smtp = screen.getByRole("group", { name: "SMTP" });
  expect(within(smtp).getByLabelText("Hostname")).toBeVisible();
  expect(within(smtp).getByRole("combobox", { name: "SMTP connection security" })).toBeVisible();
});
