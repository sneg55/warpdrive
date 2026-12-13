// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

let pathname = "/inbox";
let searchParamsStr = "";
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams(searchParamsStr),
}));

const unreadCount = vi.fn<() => number | undefined>(() => 0);
const xAccounts = vi.fn<
  () => { id: string; displayName: string; username: string; unread: number }[]
>(() => []);
type MailboxChoice = { id: string; kind: "personal" | "team"; displayName: string; unread: number };
const mailboxChoices = vi.fn<() => MailboxChoice[]>(() => []);
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    xDms: { accounts: { useQuery: () => ({ data: xAccounts() }) } },
    email: {
      mailboxes: { useQuery: () => ({ data: mailboxChoices() }) },
      inbox: { unreadCount: { useQuery: () => ({ data: unreadCount() }) } },
    },
  },
}));

import { InboxFolderRail } from "./InboxFolderRail";

afterEach(() => {
  cleanup();
  unreadCount.mockReturnValue(0);
  xAccounts.mockReturnValue([]);
  mailboxChoices.mockReturnValue([]);
  pathname = "/inbox";
  searchParamsStr = "";
});

it("renders every folder as a link carrying ?folder= and marks the one from ?folder= active", () => {
  pathname = "/inbox";
  searchParamsStr = "folder=sent";
  render(<InboxFolderRail newEmailEnabled={false} />);
  expect(screen.getByRole("link", { name: /Inbox/ })).toHaveAttribute(
    "href",
    "/inbox?folder=inbox",
  );
  const sent = screen.getByRole("link", { name: /Sent/ });
  expect(sent).toHaveAttribute("href", "/inbox?folder=sent");
  expect(sent).toHaveAttribute("aria-current", "page");
  expect(screen.queryByText(/soon/)).toBeNull();
});

it("defaults the list route with no ?folder= to Inbox active", () => {
  pathname = "/inbox";
  searchParamsStr = "";
  render(<InboxFolderRail newEmailEnabled={false} />);
  expect(screen.getByRole("link", { name: /Inbox/ })).toHaveAttribute("aria-current", "page");
});

it("keeps Inbox active on the reader route (a thread is open)", () => {
  pathname = "/inbox/thread-abc123";
  searchParamsStr = "";
  render(<InboxFolderRail newEmailEnabled={true} />);
  expect(screen.getByRole("link", { name: /Inbox/ })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("link", { name: /Sent/ })).not.toHaveAttribute("aria-current");
});

it("marks New email active on the compose route and leaves every folder inactive", () => {
  pathname = "/inbox/compose";
  searchParamsStr = "";
  render(<InboxFolderRail newEmailEnabled={true} />);
  expect(screen.getByRole("link", { name: /New email/ })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("link", { name: /Inbox/ })).not.toHaveAttribute("aria-current");
});

it("New email is a disabled, non-navigating button without a mailbox", () => {
  render(<InboxFolderRail newEmailEnabled={false} />);
  expect(screen.getByRole("button", { name: /New email/ })).toBeDisabled();
  expect(screen.queryByRole("link", { name: /New email/ })).not.toBeInTheDocument();
});

it("New email navigates to the full-pane compose route when a mailbox is connected", () => {
  render(<InboxFolderRail newEmailEnabled={true} />);
  expect(screen.getByRole("link", { name: /New email/ })).toHaveAttribute("href", "/inbox/compose");
});

it("shows an unread count badge on Inbox when the count is greater than zero", () => {
  unreadCount.mockReturnValue(3);
  render(<InboxFolderRail newEmailEnabled={false} />);
  expect(screen.getByText("3")).toBeInTheDocument();
});

it("shows no badge when the unread count is zero", () => {
  unreadCount.mockReturnValue(0);
  render(<InboxFolderRail newEmailEnabled={false} />);
  expect(screen.queryByText("0")).toBeNull();
});

it("re-derives the highlight on navigation without remounting the nav element", () => {
  pathname = "/inbox";
  searchParamsStr = "folder=inbox";
  const { rerender } = render(<InboxFolderRail newEmailEnabled={true} />);
  const navBefore = screen.getByRole("navigation", { name: "Mail folders" });
  expect(screen.getByRole("link", { name: /Inbox/ })).toHaveAttribute("aria-current", "page");

  pathname = "/inbox/thread-xyz";
  searchParamsStr = "";
  rerender(<InboxFolderRail newEmailEnabled={true} />);
  const navAfter = screen.getByRole("navigation", { name: "Mail folders" });
  expect(navAfter).toBe(navBefore);
  expect(screen.getByRole("link", { name: /Inbox/ })).toHaveAttribute("aria-current", "page");
});

it("rail lists X accounts with unread", () => {
  xAccounts.mockReturnValue([
    { id: "x1", displayName: "Brand X", username: "brand", unread: 4 },
    { id: "x2", displayName: "Support X", username: "support", unread: 0 },
  ]);
  pathname = "/inbox/x/x1";
  render(<InboxFolderRail newEmailEnabled={false} />);
  expect(screen.getByText("X accounts")).toBeInTheDocument();
  expect(screen.queryByText("Team mailboxes")).toBeNull();
  const brand = screen.getByRole("link", { name: /Brand X/ });
  expect(brand).toHaveAttribute("href", "/inbox/x/x1");
  expect(brand).toHaveAttribute("aria-current", "page");
  expect(brand).toHaveTextContent("4");
  const support = screen.getByRole("link", { name: /Support X/ });
  expect(support).toHaveAttribute("href", "/inbox/x/x2");
  expect(support).not.toHaveTextContent("0");
  expect(screen.getByRole("link", { name: /Inbox/ })).not.toHaveAttribute("aria-current");
});

it("hides the mailbox tree and X group when there are no team mailboxes and no X accounts", () => {
  render(<InboxFolderRail newEmailEnabled={false} />);
  expect(screen.queryByText("Team mailboxes")).toBeNull();
  expect(screen.queryByText("X accounts")).toBeNull();
  expect(screen.queryByRole("link", { name: /Personal mailbox/ })).toBeNull();
});

const TEAM_CHOICES: MailboxChoice[] = [
  { id: "me", kind: "personal", displayName: "Me", unread: 0 },
  { id: "t1", kind: "team", displayName: "Sales", unread: 5 },
  { id: "t2", kind: "team", displayName: "Support", unread: 0 },
];

it("shows Personal mailbox then Team mailboxes with one child link per team mailbox", () => {
  mailboxChoices.mockReturnValue(TEAM_CHOICES);
  render(<InboxFolderRail newEmailEnabled={false} />);
  expect(screen.getByRole("link", { name: "Personal mailbox" })).toHaveAttribute("href", "/inbox");
  expect(screen.getByText("Team mailboxes")).toBeInTheDocument();
  const sales = screen.getByRole("link", { name: /Sales/ });
  expect(sales).toHaveAttribute("href", "/inbox?mailbox=t1");
  expect(sales).toHaveTextContent("5");
  expect(screen.getByRole("link", { name: /Support/ })).toHaveAttribute(
    "href",
    "/inbox?mailbox=t2",
  );
});

it("selects only Personal mailbox when no mailbox param is set", () => {
  mailboxChoices.mockReturnValue(TEAM_CHOICES);
  render(<InboxFolderRail newEmailEnabled={false} />);
  expect(screen.getByRole("link", { name: "Personal mailbox" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(screen.getByRole("link", { name: /Sales/ })).not.toHaveAttribute("aria-current");
  expect(screen.getByRole("link", { name: /Support/ })).not.toHaveAttribute("aria-current");
});

it("selects only the matching team mailbox with a highlight stronger than hover", () => {
  mailboxChoices.mockReturnValue(TEAM_CHOICES);
  searchParamsStr = "mailbox=t1";
  render(<InboxFolderRail newEmailEnabled={false} />);
  const sales = screen.getByRole("link", { name: /Sales/ });
  expect(sales).toHaveAttribute("aria-current", "page");
  expect(sales.className).toContain("bg-primary/10");
  expect(sales.className).not.toContain("hover:bg-primary/10");
  expect(screen.getByRole("link", { name: "Personal mailbox" })).not.toHaveAttribute(
    "aria-current",
  );
  expect(screen.getByRole("link", { name: /Support/ })).not.toHaveAttribute("aria-current");
});

it("selects no mailbox entry on an X route and keeps X accounts outside Team mailboxes", () => {
  mailboxChoices.mockReturnValue(TEAM_CHOICES);
  xAccounts.mockReturnValue([{ id: "x1", displayName: "Brand X", username: "brand", unread: 0 }]);
  pathname = "/inbox/x/x1";
  render(<InboxFolderRail newEmailEnabled={false} />);
  expect(screen.getByRole("link", { name: "Personal mailbox" })).not.toHaveAttribute(
    "aria-current",
  );
  const teamGroup = screen.getByRole("group", { name: "Team mailboxes" });
  expect(teamGroup).not.toHaveTextContent("Brand X");
  expect(screen.getByRole("link", { name: /Brand X/ })).toHaveAttribute("aria-current", "page");
});
