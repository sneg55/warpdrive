// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

let pathname = "/email";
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
  pathname = "/email";
});

it("wraps its children with the folder rail on the reader route", () => {
  pathname = "/email/thread-1";
  render(
    <InboxShell newEmailEnabled={true}>
      <div data-testid="reader-content">a thread</div>
    </InboxShell>,
  );
  expect(screen.getByRole("navigation", { name: "Mail folders" })).toBeInTheDocument();
  expect(screen.getByTestId("reader-content")).toBeInTheDocument();
});

it("wraps its children with the folder rail on the compose route", () => {
  pathname = "/email/compose";
  render(
    <InboxShell newEmailEnabled={true}>
      <div data-testid="compose-content">a composer</div>
    </InboxShell>,
  );
  expect(screen.getByRole("navigation", { name: "Mail folders" })).toBeInTheDocument();
  expect(screen.getByTestId("compose-content")).toBeInTheDocument();
});

it("renders content in a constrained pane to the right of the rail, not full width", () => {
  pathname = "/email/thread-1";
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
