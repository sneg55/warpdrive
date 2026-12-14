// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { TeamMailboxSettings } from "./TeamMailboxSettings";

const update = vi.hoisted(() => vi.fn().mockResolvedValue({ ok: true }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("./teamMailboxActions", () => ({
  updateTeamMailboxAction: update,
  setTeamMailboxMembersAction: vi.fn().mockResolvedValue({ ok: true }),
  connectTeamMailboxStart: vi.fn(),
}));
vi.mock("./actions", () => ({
  disconnectMailboxAction: vi.fn(),
  removeMailboxAction: vi.fn(),
}));
afterEach(cleanup);

it("hides the team mailbox connect controls when Google is not configured", () => {
  render(<TeamMailboxSettings users={[]} mailboxes={[]} googleConfigured={false} />);
  expect(screen.queryByRole("button", { name: "Connect Google mailbox" })).not.toBeInTheDocument();
  expect(screen.queryByRole("combobox", { name: "Import history" })).not.toBeInTheDocument();
  expect(screen.getByText("Gmail is not configured for this deployment.")).toBeInTheDocument();
});

it("shows import status and design-system controls and saves team settings", async () => {
  render(
    <TeamMailboxSettings
      users={[{ id: "member", name: "Sam" }]}
      mailboxes={[
        {
          id: "team",
          email_address: "sales@example.com",
          display_name: "Sales",
          status: "connected",
          overdue_after_hours: 24,
          backfill_status: "failed",
          backfill_error_id: "E_GMAIL_001",
          last_error_id: null,
          backfill_days: 90,
          member_ids: ["member"],
          provider: "gmail",
          provider_base_url: null,
          smtp_host: null,
          smtp_port: null,
          imap_port: null,
          imap_secure: null,
          imap_allow_self_signed: null,
          smtp_secure: null,
          folder_roles: { inbox: null, sent: null, trash: null },
        },
      ]}
    />,
  );
  expect(screen.getByRole("button", { name: "Connect Google mailbox" })).toBeInTheDocument();
  expect(screen.getByRole("combobox", { name: "Import history" })).toBeInTheDocument();
  expect(screen.getByText(/E_GMAIL_001/)).toBeInTheDocument();
  const input = screen.getByRole("textbox", { name: "Display name" });
  await userEvent.clear(input);
  await userEvent.type(input, "Partners");
  await userEvent.click(screen.getByRole("button", { name: "Save mailbox" }));
  expect(update).toHaveBeenCalledWith(
    { accountId: "team", displayName: "Partners", overdueAfterHours: 24 },
    null,
  );
});

it("shows the folders IMAP resolved so a wrong mapping is diagnosable", () => {
  render(
    <TeamMailboxSettings
      users={[]}
      googleConfigured
      imapEnabled
      mailboxes={[
        {
          id: "team",
          email_address: "sales@example.com",
          display_name: "Sales",
          status: "connected",
          overdue_after_hours: 24,
          backfill_status: "done",
          backfill_error_id: null,
          last_error_id: null,
          backfill_days: 90,
          member_ids: [],
          provider: "imap",
          provider_base_url: "imap.example.com",
          smtp_host: "smtp.example.com",
          smtp_port: 465,
          imap_port: 143,
          imap_secure: false,
          imap_allow_self_signed: true,
          smtp_secure: false,
          folder_roles: { inbox: "INBOX", sent: "Sent Items", trash: null },
        },
      ]}
    />,
  );
  expect(screen.getByText(/inbox: INBOX/i)).toBeInTheDocument();
  expect(screen.getByText(/sent: Sent Items/i)).toBeInTheDocument();
  expect(screen.getByText(/trash: none/i)).toBeInTheDocument();
});

it("labels the history select next to the connect button instead of leaving it bare", () => {
  render(<TeamMailboxSettings users={[]} mailboxes={[]} googleConfigured />);
  expect(screen.getByText("Import history")).toBeVisible();
  const select = screen.getByRole("combobox", { name: "Import history" });
  expect(select).toHaveAccessibleName("Import history");
});

it("names the Google flow as Google and keeps its history option with it", () => {
  render(
    <TeamMailboxSettings users={[]} mailboxes={[]} googleConfigured imapEnabled agenticEnabled />,
  );
  expect(screen.getByText("Google Workspace")).toBeVisible();
  expect(screen.getByRole("button", { name: "Connect Google mailbox" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Connect team mailbox" })).not.toBeInTheDocument();
  const group = screen.getByRole("group", { name: "Google Workspace" });
  expect(within(group).getByRole("combobox", { name: "Import history" })).toBeInTheDocument();
  expect(within(group).getByRole("button", { name: "Connect Google mailbox" })).toBeInTheDocument();
  expect(within(group).queryByRole("button", { name: "Connect IMAP mailbox" })).toBeNull();
});

it("keeps the agentic and IMAP buttons outside the Google group", () => {
  render(
    <TeamMailboxSettings users={[]} mailboxes={[]} googleConfigured imapEnabled agenticEnabled />,
  );
  const group = screen.getByRole("group", { name: "Google Workspace" });
  expect(within(group).queryByRole("button", { name: "Connect agentic inbox" })).toBeNull();
  expect(screen.getByRole("button", { name: "Connect IMAP mailbox" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Connect agentic inbox" })).toBeInTheDocument();
});
