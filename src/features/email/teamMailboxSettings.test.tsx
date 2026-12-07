// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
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
vi.mock("./actions", () => ({ disconnectMailboxAction: vi.fn() }));
afterEach(cleanup);

it("hides the team mailbox connect controls when Google is not configured", () => {
  render(<TeamMailboxSettings users={[]} mailboxes={[]} googleConfigured={false} />);
  expect(screen.queryByRole("button", { name: "Connect team mailbox" })).not.toBeInTheDocument();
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
          folder_roles: { inbox: null, sent: null, trash: null },
        },
      ]}
    />,
  );
  expect(screen.getByRole("button", { name: "Connect team mailbox" })).toBeInTheDocument();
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
          folder_roles: { inbox: "INBOX", sent: "Sent Items", trash: null },
        },
      ]}
    />,
  );
  expect(screen.getByText(/inbox: INBOX/i)).toBeInTheDocument();
  expect(screen.getByText(/sent: Sent Items/i)).toBeInTheDocument();
  expect(screen.getByText(/trash: none/i)).toBeInTheDocument();
});
