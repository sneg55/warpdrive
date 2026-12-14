// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

let pathname = "/inbox";
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams(""),
}));
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    xDms: { accounts: { useQuery: () => ({ data: [] }) } },
    email: {
      mailboxes: { useQuery: () => ({ data: [] }) },
      inbox: { unreadCount: { useQuery: () => ({ data: 0 }) } },
    },
  },
}));

import { InboxShell } from "./InboxShell";

afterEach(() => {
  cleanup();
  pathname = "/inbox";
});

it("wraps its children with the folder rail on the reader route", () => {
  pathname = "/inbox/thread-1";
  render(
    <InboxShell newEmailEnabled={true}>
      <div data-testid="reader-content">a thread</div>
    </InboxShell>,
  );
  expect(screen.getByRole("navigation", { name: "Mail folders" })).toBeInTheDocument();
  expect(screen.getByTestId("reader-content")).toBeInTheDocument();
});

it("wraps its children with the folder rail on the compose route", () => {
  pathname = "/inbox/compose";
  render(
    <InboxShell newEmailEnabled={true}>
      <div data-testid="compose-content">a composer</div>
    </InboxShell>,
  );
  expect(screen.getByRole("navigation", { name: "Mail folders" })).toBeInTheDocument();
  expect(screen.getByTestId("compose-content")).toBeInTheDocument();
});

it("hides the folder rail on the Email landing page when no mailbox is configured", () => {
  pathname = "/inbox";
  render(
    <InboxShell newEmailEnabled={false} mailboxConfigured={false}>
      <div data-testid="notice">No mailboxes are connected</div>
    </InboxShell>,
  );
  expect(screen.queryByRole("navigation", { name: "Mail folders" })).not.toBeInTheDocument();
  expect(screen.getByTestId("notice")).toBeVisible();
});

it("keeps the folder rail on the Email landing page for a user with X accounts but no mailbox", () => {
  pathname = "/inbox";
  render(
    <InboxShell newEmailEnabled={false} mailboxConfigured={false} xAccountsConfigured>
      <div data-testid="notice">No mailboxes are connected</div>
    </InboxShell>,
  );
  expect(screen.getByRole("navigation", { name: "Mail folders" })).toBeInTheDocument();
  expect(screen.getByTestId("notice")).toBeVisible();
});

it.each([
  "/inbox/x/account-1",
  "/inbox/thread-1",
])("keeps the folder rail on %s when no mailbox is configured", (route) => {
  pathname = route;
  render(
    <InboxShell newEmailEnabled={false} mailboxConfigured={false}>
      <div data-testid="route-content">content</div>
    </InboxShell>,
  );
  expect(screen.getByRole("navigation", { name: "Mail folders" })).toBeInTheDocument();
  expect(screen.getByTestId("route-content")).toBeVisible();
});

it("renders content in a constrained pane to the right of the rail, not full width", () => {
  pathname = "/inbox/thread-1";
  render(
    <InboxShell newEmailEnabled={true}>
      <div data-testid="reader-content">a thread</div>
    </InboxShell>,
  );
  const nav = screen.getByRole("navigation", { name: "Mail folders" });
  const contentPane = screen.getByTestId("reader-content").parentElement;
  expect(contentPane).toHaveClass("min-w-0", "flex-1");
  expect(nav.parentElement).toBe(contentPane?.parentElement);
});
