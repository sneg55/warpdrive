// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ mailboxes: [] as unknown[] }));

vi.mock("next/navigation", () => ({
  redirect: () => {
    throw new Error("NEXT_REDIRECT");
  },
}));
vi.mock("@/server/trpc/context", () => ({
  createContext: () => Promise.resolve({ actor: { id: "actor-1" }, db: {} }),
}));
vi.mock("@/db/client", () => ({ db: {} }));
vi.mock("@/features/email/actorMailboxes", () => ({
  listActorMailboxes: () => Promise.resolve(state.mailboxes),
}));
vi.mock("./InboxShell", () => ({
  InboxShell: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="inbox-shell">{children}</div>
  ),
}));

import InboxLayout from "./layout";

async function renderLayout() {
  render(await InboxLayout({ children: <p>page body</p> }));
}

afterEach(cleanup);
beforeEach(() => {
  state.mailboxes = [];
});

it("shows a configuration notice instead of the email client when nothing is connected", async () => {
  await renderLayout();
  expect(screen.getByText("No mailboxes are connected")).toBeInTheDocument();
  expect(screen.queryByTestId("inbox-shell")).toBeNull();
  expect(screen.queryByText("page body")).toBeNull();
});

it("points at both places a mailbox can be configured", async () => {
  await renderLayout();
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
  state.mailboxes = [{ id: "a", kind: "personal", status: "connected" }];
  await renderLayout();
  expect(screen.queryByText("No mailboxes are connected")).toBeNull();
  expect(screen.getByTestId("inbox-shell")).toBeInTheDocument();
  expect(screen.getByText("page body")).toBeInTheDocument();
});

it("keeps the client for a disconnected mailbox, whose synced mail is still readable", async () => {
  state.mailboxes = [{ id: "a", kind: "personal", status: "disconnected" }];
  await renderLayout();
  expect(screen.queryByText("No mailboxes are connected")).toBeNull();
  expect(screen.getByTestId("inbox-shell")).toBeInTheDocument();
});
