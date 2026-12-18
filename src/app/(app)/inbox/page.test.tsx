// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  mailboxes: [] as Array<{
    id: string;
    emailAddress: string;
    displayName: string;
    kind: "personal" | "team";
    provider: "gmail";
    status: string;
    unread: number;
  }>,
}));

const listActorMailboxes = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: () => {
    throw new Error("NEXT_REDIRECT");
  },
}));
vi.mock("@/server/trpc/context", () => ({
  createContext: () => Promise.resolve({ actor: { id: "actor-1" } }),
}));
vi.mock("@/features/email/actorMailboxes", () => ({ listActorMailboxes }));
vi.mock("@/features/email/mailboxSyncPhase", () => ({
  readMailboxSyncPhase: () => Promise.resolve("ready"),
}));
vi.mock("@/features/observability/serverTiming", () => ({
  timingRoute: () => Promise.resolve(),
  timed: (_name: string, work: () => Promise<unknown>) => work(),
}));
vi.mock("./InboxListClient", () => ({
  InboxListClient: ({ mailbox }: { mailbox?: string }) => (
    <div data-testid="inbox-client">{mailbox ?? "personal"}</div>
  ),
}));

import InboxPage from "./page";

function renderPage(
  searchParams: Record<string, string | string[] | undefined> = {},
): Promise<unknown> {
  return InboxPage({ searchParams: Promise.resolve(searchParams) }).then((page) => render(page));
}

afterEach(cleanup);
beforeEach(() => {
  state.mailboxes = [];
  listActorMailboxes.mockReset();
  listActorMailboxes.mockImplementation(() => Promise.resolve(state.mailboxes));
});

it("shows a configuration notice instead of the email client when no mailbox is connected", async () => {
  await renderPage();
  expect(screen.getByText("No mailboxes are connected")).toBeInTheDocument();
  expect(screen.queryByTestId("inbox-client")).toBeNull();
});

it("points at both places a mailbox can be configured", async () => {
  await renderPage();
  expect(screen.getByRole("link", { name: /email sync/i })).toHaveAttribute(
    "href",
    "/settings/email-sync",
  );
  expect(screen.getByRole("link", { name: /team mailboxes/i })).toHaveAttribute(
    "href",
    "/settings/team-mailboxes",
  );
});

it("renders the email client once a mailbox exists", async () => {
  state.mailboxes = [
    {
      id: "a",
      emailAddress: "me@example.com",
      displayName: "Me",
      kind: "personal",
      provider: "gmail",
      status: "connected",
      unread: 0,
    },
  ];
  await renderPage();
  expect(screen.queryByText("No mailboxes are connected")).toBeNull();
  expect(screen.getByTestId("inbox-client")).toBeInTheDocument();
});

it.each([
  "disconnected",
  "error",
])("keeps the client for a %s mailbox, whose synced mail is still readable", async (status) => {
  state.mailboxes = [
    {
      id: "a",
      emailAddress: "me@example.com",
      displayName: "Me",
      kind: "personal",
      provider: "gmail",
      status,
      unread: 0,
    },
  ];
  await renderPage();
  expect(screen.queryByText("No mailboxes are connected")).toBeNull();
  expect(screen.getByTestId("inbox-client")).toBeInTheDocument();
});

it("says when the mailbox just connected but its first sync was not queued", async () => {
  state.mailboxes = [
    {
      id: "a",
      emailAddress: "me@example.com",
      displayName: "Me",
      kind: "personal",
      provider: "gmail",
      status: "connected",
      unread: 0,
    },
  ];
  await renderPage({ connect: "sync_not_queued" });
  expect(screen.getByRole("alert")).toHaveTextContent(/sync could not be queued/);
  expect(screen.getByTestId("inbox-client")).toBeInTheDocument();
});

it("says a first connect failed even while no mailbox exists yet", async () => {
  await renderPage({ connect: "error" });
  expect(screen.getByRole("alert")).toHaveTextContent(/Connecting the mailbox failed/);
  expect(screen.getByText("No mailboxes are connected")).toBeInTheDocument();
});
