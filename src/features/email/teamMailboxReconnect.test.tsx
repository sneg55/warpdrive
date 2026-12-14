// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { TeamMailboxSettings } from "./TeamMailboxSettings";

const connect = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ ok: false, error: { id: "E_TEST_001" } }),
);
const removeMailbox = vi.hoisted(() => vi.fn().mockResolvedValue({ ok: true }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("./teamMailboxActions", () => ({
  updateTeamMailboxAction: vi.fn(),
  setTeamMailboxMembersAction: vi.fn(),
  connectTeamMailboxStart: connect,
}));
vi.mock("./actions", () => ({
  disconnectMailboxAction: vi.fn(),
  removeMailboxAction: removeMailbox,
}));
afterEach(cleanup);

const mailbox = {
  id: "team",
  email_address: "sales@example.com",
  display_name: "Sales",
  status: "connected" as string,
  overdue_after_hours: 24,
  backfill_status: "failed",
  backfill_error_id: "E_GMAIL_002",
  last_error_id: null,
  backfill_days: 90,
  member_ids: [],
  provider: "gmail" as const,
  provider_base_url: null as string | null,
  smtp_host: null as string | null,
  smtp_port: null as number | null,
  imap_port: null as number | null,
  imap_secure: null as boolean | null,
  imap_allow_self_signed: null as boolean | null,
  smtp_secure: null as boolean | null,
  folder_roles: { inbox: null, sent: null, trash: null } as {
    inbox: string | null;
    sent: string | null;
    trash: string | null;
  },
};

const imapMailbox = {
  ...mailbox,
  provider: "imap" as const,
  provider_base_url: "imap.example.com",
  smtp_host: "smtp.example.com",
  smtp_port: 465,
  imap_port: 143,
  imap_secure: false,
  imap_allow_self_signed: true,
  smtp_secure: false,
};

it("offers a reconnect for a disconnected team mailbox, signed in as that mailbox", async () => {
  render(<TeamMailboxSettings users={[]} mailboxes={[{ ...mailbox, status: "disconnected" }]} />);
  expect(screen.getByText(/Google disconnected this mailbox/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Disconnect" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Remove mailbox" })).toBeEnabled();
  await userEvent.click(screen.getByRole("button", { name: "Reconnect" }));
  expect(connect).toHaveBeenCalledWith({ backfillDays: 90, loginHint: "sales@example.com" }, null);
});

it("hides the reconnect for a disconnected Gmail mailbox when Google is not configured", () => {
  render(
    <TeamMailboxSettings
      users={[]}
      mailboxes={[{ ...mailbox, status: "disconnected" }]}
      googleConfigured={false}
    />,
  );
  expect(screen.queryByRole("button", { name: "Reconnect" })).not.toBeInTheDocument();
});

it("offers Connect IMAP mailbox when the flag is on and hides it otherwise", () => {
  render(<TeamMailboxSettings users={[]} mailboxes={[]} imapEnabled />);
  expect(screen.getByRole("button", { name: "Connect IMAP mailbox" })).toBeInTheDocument();
  cleanup();
  render(<TeamMailboxSettings users={[]} mailboxes={[]} />);
  expect(screen.queryByRole("button", { name: "Connect IMAP mailbox" })).not.toBeInTheDocument();
});

it("shows the IMAP badge and Reconnect plus Disconnect for a connected IMAP mailbox", () => {
  render(<TeamMailboxSettings users={[]} mailboxes={[imapMailbox]} imapEnabled />);
  expect(screen.getByText("IMAP")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Reconnect" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Disconnect" })).toBeInTheDocument();
});

it("hides the IMAP reconnect when the flag is off", () => {
  render(<TeamMailboxSettings users={[]} mailboxes={[imapMailbox]} />);
  expect(screen.queryByRole("button", { name: "Reconnect" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Disconnect" })).toBeInTheDocument();
});

it("does not show the Google reconnect copy for a disconnected IMAP mailbox", () => {
  render(
    <TeamMailboxSettings
      users={[]}
      mailboxes={[{ ...imapMailbox, status: "disconnected" }]}
      imapEnabled
    />,
  );
  expect(screen.queryByText(/Google disconnected this mailbox/)).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Reconnect" })).toBeInTheDocument();
});

it("shows no reconnect for a connected team mailbox", () => {
  render(<TeamMailboxSettings users={[]} mailboxes={[{ ...mailbox, status: "connected" }]} />);
  expect(screen.queryByRole("button", { name: "Reconnect" })).not.toBeInTheDocument();
});

it("disables Remove mailbox while the team mailbox is connected and explains why on hover", async () => {
  render(<TeamMailboxSettings users={[]} mailboxes={[mailbox]} />);
  const remove = screen.getByRole("button", { name: "Remove mailbox" });
  expect(remove).toBeDisabled();
  expect(screen.getByRole("button", { name: "Disconnect" })).toBeEnabled();
  await userEvent.hover(remove);
  expect(await screen.findByText("Disconnect first")).toBeInTheDocument();
});

it("removes a disconnected team mailbox after confirmation", async () => {
  removeMailbox.mockClear();
  render(<TeamMailboxSettings users={[]} mailboxes={[{ ...mailbox, status: "disconnected" }]} />);
  await userEvent.click(screen.getByRole("button", { name: "Remove mailbox" }));
  expect(removeMailbox).not.toHaveBeenCalled();
  expect(screen.getByRole("alertdialog")).toHaveTextContent("Remove mailbox permanently?");
  await userEvent.click(screen.getByRole("button", { name: "Remove permanently" }));
  expect(removeMailbox).toHaveBeenCalledWith(null, { accountId: "team" });
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
});

it("prefills the reconnect dialog from the stored IMAP endpoint", async () => {
  render(<TeamMailboxSettings users={[]} mailboxes={[imapMailbox]} imapEnabled />);
  await userEvent.click(screen.getByRole("button", { name: "Reconnect" }));
  const imap = screen.getByRole("group", { name: "IMAP" });
  const smtp = screen.getByRole("group", { name: "SMTP" });
  expect(within(imap).getByLabelText("Port")).toHaveValue("143");
  expect(
    within(imap).getByRole("combobox", { name: "IMAP connection security" }),
  ).toHaveTextContent("STARTTLS");
  expect(within(smtp).getByLabelText("Port")).toHaveValue("465");
  expect(
    within(smtp).getByRole("combobox", { name: "SMTP connection security" }),
  ).toHaveTextContent("STARTTLS");
  expect(screen.getByLabelText("Allow self-signed certificates")).toBeChecked();
});
