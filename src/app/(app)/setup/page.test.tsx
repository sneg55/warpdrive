// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ actor: null as { id: string; type: string } | null }));
const loadSetup = vi.hoisted(() => vi.fn(() => Promise.resolve({})));

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/db/client", () => ({ db: {} }));
vi.mock("@/server/trpc/context", () => ({ createContext: () => Promise.resolve(session) }));
vi.mock("@/features/setup/setupState", () => ({ loadSetup }));
vi.mock("@/features/setup/mailboxStep", () => ({
  readMailboxStep: (_db: unknown, id: string) => Promise.resolve(`mailbox of ${id}`),
}));
vi.mock("@/features/settings/readBaseCurrency", () => ({
  readBaseCurrency: () => Promise.resolve("EUR"),
}));
vi.mock("@/features/setup/ui/SetupChecklist", () => ({
  SetupChecklist: (props: { currency: string; mailbox: string }) => (
    <p>{`${props.currency}, ${props.mailbox}`}</p>
  ),
}));

import SetupPage from "./page";

afterEach(() => {
  cleanup();
  loadSetup.mockClear();
});

it("shows an admin the checklist with the workspace currency and their own mailbox", async () => {
  session.actor = { id: "ann", type: "admin" };
  render(await SetupPage());
  expect(screen.getByText("EUR, mailbox of ann")).toBeTruthy();
});

it("does not exist for a user who is not an admin, and reads nothing for them", async () => {
  session.actor = { id: "ben", type: "regular" };
  await expect(SetupPage()).rejects.toThrow("NOT_FOUND");
  expect(loadSetup).not.toHaveBeenCalled();
});

it("sends a signed-out visitor to the login page", async () => {
  session.actor = null;
  await expect(SetupPage()).rejects.toThrow("REDIRECT /login");
});
