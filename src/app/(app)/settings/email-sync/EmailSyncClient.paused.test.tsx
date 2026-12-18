// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";

vi.mock("@/features/email/actions", () => ({
  connectGmailStart: vi.fn(),
  disconnectMailboxAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf-token" }));

import { EmailSyncClient, type MailboxView } from "./EmailSyncClient";
import { EMAIL_SYNC_STRINGS } from "./strings";

afterEach(cleanup);

const paused: MailboxView = {
  id: "acc-1",
  emailAddress: "rep@example.com",
  status: "error",
  provider: "gmail",
  lastSyncAtIso: "2026-09-15T14:51:10.000Z",
  lastErrorId: ERROR_IDS.GMAIL_SYNC_PAUSED,
};

it.each([
  "connected",
  "error",
] as const)("tells the owner a paused %s mailbox needs reconnecting and offers Reconnect and Disconnect", async (status) => {
  render(<EmailSyncClient mailbox={{ ...paused, status }} />);
  expect(screen.getByText(EMAIL_SYNC_STRINGS.statusPaused)).toBeInTheDocument();
  await waitFor(() => expect(screen.getByText(EMAIL_SYNC_STRINGS.pausedHint)).toBeInTheDocument());
  expect(screen.queryByText(EMAIL_SYNC_STRINGS.stalledHint)).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: EMAIL_SYNC_STRINGS.reconnect })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: EMAIL_SYNC_STRINGS.disconnect })).toBeInTheDocument();
});
