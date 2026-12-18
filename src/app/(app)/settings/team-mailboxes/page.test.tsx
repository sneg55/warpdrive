// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/server/trpc/context", () => ({
  createContext: () => Promise.resolve({ actor: { id: "admin-1", type: "admin" }, db: {} }),
}));
vi.mock("@/features/email/teamMailboxAdmin", () => ({
  listTeamMailboxSettings: () => Promise.resolve({ ok: true, value: [] }),
}));
vi.mock("@/features/identity/users.service", () => ({
  listAssignableUsers: () => Promise.resolve([]),
}));
vi.mock("@/features/x-dms/settings", () => ({ isXDmsEnabled: () => false }));
vi.mock("@/features/x-dms/accountAdmin", () => ({ listXAccountsForAdmin: vi.fn() }));
vi.mock("@/features/x-dms/ui/XAccountsCard", () => ({ XAccountsCard: () => null }));
vi.mock("@/features/email/TeamMailboxSettings", () => ({
  TeamMailboxSettings: () => <div data-testid="team-mailboxes" />,
}));

import TeamMailboxesPage from "./page";

afterEach(cleanup);

async function renderPage(searchParams: Record<string, string>): Promise<void> {
  render(await TeamMailboxesPage({ searchParams: Promise.resolve(searchParams) }));
}

it("says when a connected team mailbox's first sync was not queued", async () => {
  await renderPage({ mailbox: "m1", connect: "sync_not_queued" });
  expect(screen.getByRole("alert")).toHaveTextContent(/sync could not be queued/);
  expect(screen.getByTestId("team-mailboxes")).toBeInTheDocument();
});

it("shows no connect notice on a plain visit", async () => {
  await renderPage({});
  expect(screen.queryByRole("alert")).toBeNull();
});
