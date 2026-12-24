// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const connectGmailStart = vi.fn();
const disconnectMailboxAction = vi.fn();
const refresh = vi.fn();

vi.mock("@/features/email/actions", () => ({
  connectGmailStart: (csrf: string | null) => connectGmailStart(csrf),
  disconnectMailboxAction: (csrf: string | null, input: unknown) =>
    disconnectMailboxAction(csrf, input),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf-token" }));

import { ViewerTimeZoneProvider } from "@/lib/useViewerZone";
import { EmailSyncClient, type MailboxView } from "./EmailSyncClient";

function withZone(node: React.ReactNode, zone: string): React.ReactNode {
  return <ViewerTimeZoneProvider value={zone}>{node}</ViewerTimeZoneProvider>;
}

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
    render(withZone(<EmailSyncClient mailbox={null} />, "UTC"));
    expect(screen.getByText("No mailbox is connected yet.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Connect Gmail" }));
    await waitFor(() =>
      expect(window.location.href).toBe("https://accounts.google.com/o/oauth2/v2/auth?x=1"),
    );
    expect(connectGmailStart).toHaveBeenCalledExactlyOnceWith("csrf-token");
  });

  it("shows the not-configured message when the connect action refuses", async () => {
    connectGmailStart.mockResolvedValue({ ok: false, error: { id: "E_GMAIL_030" } });
    render(withZone(<EmailSyncClient mailbox={null} />, "UTC"));
    fireEvent.click(screen.getByRole("button", { name: "Connect Gmail" }));
    await waitFor(() =>
      expect(screen.getByText("Gmail is not configured for this deployment.")).toBeInTheDocument(),
    );
  });

  it("hides Connect Gmail when Google is not configured", () => {
    render(withZone(<EmailSyncClient mailbox={null} googleConfigured={false} />, "UTC"));
    expect(screen.queryByRole("button", { name: "Connect Gmail" })).not.toBeInTheDocument();
    expect(screen.getByText("Gmail is not configured for this deployment.")).toBeInTheDocument();
  });

  it("keeps Disconnect available for a connected mailbox when Google is not configured", () => {
    render(withZone(<EmailSyncClient mailbox={connected} googleConfigured={false} />, "UTC"));
    expect(screen.getByRole("button", { name: "Disconnect" })).toBeInTheDocument();
  });

  it("explains a mailbox denial when Disconnect is refused", async () => {
    disconnectMailboxAction.mockResolvedValue({
      ok: false,
      error: { id: "E_PERM_001", denial: { kind: "reason", reason: "mailbox_manager" } },
    });
    render(withZone(<EmailSyncClient mailbox={connected} />, "UTC"));
    fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    await waitFor(() =>
      expect(
        screen.getByText("Only the mailbox owner can change its settings."),
      ).toBeInTheDocument(),
    );
  });

  it("renders the last sync in the viewer's zone, so server and client agree on the text", () => {
    render(withZone(<EmailSyncClient mailbox={connected} />, "Europe/Rome"));
    expect(screen.getByText("Last synced 7/1/2026, 12:00:00 PM")).toBeInTheDocument();
  });

  it("renders a different string for a different viewer zone, proving the zone is the only input", () => {
    render(withZone(<EmailSyncClient mailbox={connected} />, "UTC"));
    expect(screen.getByText("Last synced 7/1/2026, 10:00:00 AM")).toBeInTheDocument();
  });

  it("shows the connected address, last sync, and a Disconnect button when connected", () => {
    render(withZone(<EmailSyncClient mailbox={connected} />, "UTC"));
    expect(screen.getByText("Connected as rep@example.com")).toBeInTheDocument();
    expect(screen.getByText(/Last synced/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Disconnect" })).toBeInTheDocument();
  });

  it("Disconnect calls the action with csrf + account id then refreshes", async () => {
    disconnectMailboxAction.mockResolvedValue({ ok: true, value: { disconnected: true } });
    render(withZone(<EmailSyncClient mailbox={connected} />, "UTC"));
    fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    await waitFor(() =>
      expect(disconnectMailboxAction).toHaveBeenCalledWith("csrf-token", { accountId: "acc-1" }),
    );
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("shows Reconnect and the last error for a disconnected mailbox", () => {
    render(
      withZone(
        <EmailSyncClient
          mailbox={{ ...connected, status: "disconnected", lastErrorId: "E_GMAIL_002" }}
        />,
        "UTC",
      ),
    );
    expect(screen.getByRole("button", { name: "Reconnect" })).toBeInTheDocument();
    expect(screen.getByText(/E_GMAIL_002/)).toBeInTheDocument();
  });

  it("fills the disconnected status dot from a token so it shows on a dark card", () => {
    const { container } = render(withZone(<EmailSyncClient mailbox={null} />, "UTC"));
    const dot = container.querySelector('[data-status="none"]');
    expect(dot).toHaveClass("bg-muted-foreground/40");
    expect(dot?.className).not.toMatch(/-gray-/);
  });

  it("offers Connect IMAP when enabled and no mailbox is linked", () => {
    render(withZone(<EmailSyncClient mailbox={null} imapEnabled />, "UTC"));
    expect(screen.getByRole("button", { name: "Connect IMAP" })).toBeInTheDocument();
  });

  it("hides Connect IMAP when the flag is off", () => {
    render(withZone(<EmailSyncClient mailbox={null} />, "UTC"));
    expect(screen.queryByRole("button", { name: "Connect IMAP" })).not.toBeInTheDocument();
  });

  it("hides Connect IMAP once a mailbox is linked", () => {
    render(withZone(<EmailSyncClient mailbox={connected} imapEnabled />, "UTC"));
    expect(screen.queryByRole("button", { name: "Connect IMAP" })).not.toBeInTheDocument();
  });

  it("offers Reconnect and Disconnect for a connected IMAP mailbox", () => {
    render(
      withZone(<EmailSyncClient mailbox={{ ...connected, provider: "imap" }} imapEnabled />, "UTC"),
    );
    expect(screen.getByRole("button", { name: "Reconnect" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Disconnect" })).toBeInTheDocument();
  });

  it("opens the IMAP reconnect dialog for a disconnected IMAP mailbox", async () => {
    render(
      withZone(
        <EmailSyncClient
          mailbox={{ ...connected, status: "disconnected", provider: "imap" }}
          imapEnabled
        />,
        "UTC",
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Reconnect" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Reconnect IMAP mailbox");
  });

  it("keeps the Gmail reconnect for a disconnected Gmail mailbox when IMAP is enabled", () => {
    render(
      withZone(
        <EmailSyncClient mailbox={{ ...connected, status: "disconnected" }} imapEnabled />,
        "UTC",
      ),
    );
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

describe("last sync hydration", () => {
  it("renders the stored zone on the server, so the client renders the same text", () => {
    const serverMarkup = renderToStaticMarkup(
      withZone(<EmailSyncClient mailbox={connected} />, "Europe/Rome"),
    );
    expect(serverMarkup).toContain("Last synced 7/1/2026, 12:00:00 PM");
  });

  it("does not guess a zone on the server when the viewer uses the browser default", () => {
    const serverMarkup = renderToStaticMarkup(<EmailSyncClient mailbox={connected} />);
    expect(serverMarkup).not.toContain("Last synced");
  });

  it("fills the browser-default zone in once mounted, from the browser and not the server", () => {
    render(<EmailSyncClient mailbox={connected} />);
    expect(screen.getByText(/Last synced/)).toBeInTheDocument();
  });

  it("ignores a stored zone the platform does not know rather than throwing", () => {
    render(withZone(<EmailSyncClient mailbox={connected} />, "Mars/Olympus_Mons"));
    expect(screen.getByText(/Last synced 7\/1\/2026, 10:00:00 AM/)).toBeInTheDocument();
  });
});
