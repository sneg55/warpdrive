// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const connectGmailStart = vi.fn();
const disconnectMailboxAction = vi.fn();
const removeMailboxAction = vi.fn();
const refresh = vi.fn();

vi.mock("@/features/email/actions", () => ({
  connectGmailStart: () => connectGmailStart(),
  disconnectMailboxAction: (csrf: string | null, input: unknown) =>
    disconnectMailboxAction(csrf, input),
  removeMailboxAction: (csrf: string | null, input: unknown) => removeMailboxAction(csrf, input),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf-token" }));

import { EmailSyncClient, type MailboxView } from "./EmailSyncClient";

const originalLocation = window.location;

const connected: MailboxView = {
  id: "acc-1",
  emailAddress: "rep@example.com",
  status: "connected",
  provider: "gmail",
  lastSyncAtIso: "2026-07-01T10:00:00.000Z",
  lastErrorId: null,
};

beforeEach(() => {
  connectGmailStart.mockReset();
  disconnectMailboxAction.mockReset();
  removeMailboxAction.mockReset();
  refresh.mockReset();
  Object.defineProperty(window, "location", { configurable: true, value: { href: "" } });
});
afterEach(() => {
  cleanup();
  Object.defineProperty(window, "location", { configurable: true, value: originalLocation });
});

describe("EmailSyncClient", () => {
  it("shows Connect when no mailbox is linked and redirects to the consent URL", async () => {
    connectGmailStart.mockResolvedValue({
      ok: true,
      value: { url: "https://accounts.google.com/o/oauth2/v2/auth?x=1" },
    });
    render(<EmailSyncClient mailbox={null} />);
    expect(screen.getByText("No mailbox is connected yet.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Connect Gmail" }));
    await waitFor(() =>
      expect(window.location.href).toBe("https://accounts.google.com/o/oauth2/v2/auth?x=1"),
    );
    expect(connectGmailStart).toHaveBeenCalledTimes(1);
  });

  it("shows the not-configured message when the connect action refuses", async () => {
    connectGmailStart.mockResolvedValue({ ok: false, error: { id: "E_GMAIL_030" } });
    render(<EmailSyncClient mailbox={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Connect Gmail" }));
    await waitFor(() =>
      expect(screen.getByText("Gmail is not configured for this deployment.")).toBeInTheDocument(),
    );
  });

  it("hides Connect Gmail when Google is not configured", () => {
    render(<EmailSyncClient mailbox={null} googleConfigured={false} />);
    expect(screen.queryByRole("button", { name: "Connect Gmail" })).not.toBeInTheDocument();
    expect(screen.getByText("Gmail is not configured for this deployment.")).toBeInTheDocument();
  });

  it("keeps Disconnect available for a connected mailbox when Google is not configured", () => {
    render(<EmailSyncClient mailbox={connected} googleConfigured={false} />);
    expect(screen.getByRole("button", { name: "Disconnect" })).toBeInTheDocument();
  });

  it("shows the connected address, last sync, and a Disconnect button when connected", () => {
    render(<EmailSyncClient mailbox={connected} />);
    expect(screen.getByText("Connected as rep@example.com")).toBeInTheDocument();
    expect(screen.getByText(/Last synced/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Disconnect" })).toBeInTheDocument();
  });

  it("Disconnect calls the action with csrf + account id then refreshes", async () => {
    disconnectMailboxAction.mockResolvedValue({ ok: true, value: { disconnected: true } });
    render(<EmailSyncClient mailbox={connected} />);
    fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    await waitFor(() =>
      expect(disconnectMailboxAction).toHaveBeenCalledWith("csrf-token", { accountId: "acc-1" }),
    );
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("offers Remove mailbox for a disconnected mailbox and asks before deleting", async () => {
    removeMailboxAction.mockResolvedValue({ ok: true, value: { removed: true } });
    render(<EmailSyncClient mailbox={{ ...connected, status: "disconnected" }} />);
    expect(screen.getByRole("button", { name: "Disconnect" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Remove mailbox" }));
    expect(removeMailboxAction).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Remove mailbox permanently?");
    await userEvent.click(screen.getByRole("button", { name: "Remove permanently" }));
    await waitFor(() =>
      expect(removeMailboxAction).toHaveBeenCalledWith("csrf-token", { accountId: "acc-1" }),
    );
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("disables Remove mailbox while connected and explains why on hover", async () => {
    render(<EmailSyncClient mailbox={connected} />);
    const remove = screen.getByRole("button", { name: "Remove mailbox" });
    expect(remove).toBeDisabled();
    expect(screen.getByRole("button", { name: "Disconnect" })).toBeEnabled();
    await userEvent.hover(remove);
    expect(await screen.findByText("Disconnect first")).toBeInTheDocument();
  });

  it("disables Disconnect when the mailbox is disconnected", () => {
    render(<EmailSyncClient mailbox={{ ...connected, status: "disconnected" }} />);
    expect(screen.getByRole("button", { name: "Disconnect" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Remove mailbox" })).toBeEnabled();
  });

  it("shows Reconnect and the last error for a disconnected mailbox", () => {
    render(
      <EmailSyncClient
        mailbox={{ ...connected, status: "disconnected", lastErrorId: "E_GMAIL_002" }}
      />,
    );
    expect(screen.getByRole("button", { name: "Reconnect" })).toBeInTheDocument();
    expect(screen.getByText(/E_GMAIL_002/)).toBeInTheDocument();
  });

  it("fills the disconnected status dot from a token so it shows on a dark card", () => {
    const { container } = render(<EmailSyncClient mailbox={null} />);
    const dot = container.querySelector('[data-status="none"]');
    expect(dot).toHaveClass("bg-muted-foreground/40");
    expect(dot?.className).not.toMatch(/-gray-/);
  });

  it("offers Connect IMAP when enabled and no mailbox is linked", () => {
    render(<EmailSyncClient mailbox={null} imapEnabled />);
    expect(screen.getByRole("button", { name: "Connect IMAP" })).toBeInTheDocument();
  });

  it("hides Connect IMAP when the flag is off", () => {
    render(<EmailSyncClient mailbox={null} />);
    expect(screen.queryByRole("button", { name: "Connect IMAP" })).not.toBeInTheDocument();
  });

  it("hides Connect IMAP once a mailbox is linked", () => {
    render(<EmailSyncClient mailbox={connected} imapEnabled />);
    expect(screen.queryByRole("button", { name: "Connect IMAP" })).not.toBeInTheDocument();
  });

  it("offers Reconnect and Disconnect for a connected IMAP mailbox", () => {
    render(<EmailSyncClient mailbox={{ ...connected, provider: "imap" }} imapEnabled />);
    expect(screen.getByRole("button", { name: "Reconnect" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Disconnect" })).toBeInTheDocument();
  });

  it("opens the IMAP reconnect dialog for a disconnected IMAP mailbox", async () => {
    render(
      <EmailSyncClient
        mailbox={{ ...connected, status: "disconnected", provider: "imap" }}
        imapEnabled
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Reconnect" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Reconnect IMAP mailbox");
  });

  it("keeps the Gmail reconnect for a disconnected Gmail mailbox when IMAP is enabled", () => {
    render(<EmailSyncClient mailbox={{ ...connected, status: "disconnected" }} imapEnabled />);
    expect(screen.getByRole("button", { name: "Reconnect" })).toBeInTheDocument();
  });
});

it("prefills the personal IMAP reconnect dialog from the stored endpoint", async () => {
  render(
    <EmailSyncClient
      mailbox={{
        ...connected,
        provider: "imap",
        status: "disconnected",
        imapPort: 143,
        imapSecure: false,
        imapAllowSelfSigned: true,
        smtpHost: "relay.example.com",
        smtpPort: 2587,
        smtpSecure: false,
      }}
      imapEnabled
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Reconnect" }));
  const dialog = await screen.findByRole("dialog");
  const imap = within(dialog).getByRole("group", { name: "IMAP" });
  const smtp = within(dialog).getByRole("group", { name: "SMTP" });
  expect(within(imap).getByLabelText("Port")).toHaveValue("143");
  expect(
    within(imap).getByRole("combobox", { name: "IMAP connection security" }),
  ).toHaveTextContent("STARTTLS");
  expect(within(smtp).getByLabelText("Hostname")).toHaveValue("relay.example.com");
  expect(within(smtp).getByLabelText("Port")).toHaveValue("2587");
  expect(
    within(smtp).getByRole("combobox", { name: "SMTP connection security" }),
  ).toHaveTextContent("STARTTLS");
  expect(within(dialog).getByLabelText("Allow self-signed certificates")).toBeChecked();
});
