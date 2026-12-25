// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ViewerTimeZoneProvider } from "@/lib/useViewerZone";
import type { LinkListItem } from "../linkSummary";
import {
  choose,
  LINK_ID,
  linkItem,
  press,
  resetServer,
  server,
  specificItem,
  stubBrowserApis,
} from "./schedulerTestKit";

vi.mock("../actions", () => ({
  resendUnsentAction: () => Promise.resolve({ ok: true, value: { queued: 2, failed: 0 } }),
}));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("./LinkEditorDialog", () => ({
  LinkEditorDialog: ({ mode, onClose }: { mode: object; onClose: () => void }) => (
    <button type="button" onClick={onClose}>
      Editor {JSON.stringify(mode)}
    </button>
  ),
}));
vi.mock("next/navigation", () => ({ unstable_isUnrecognizedActionError: () => false }));
vi.mock("@/lib/trpc-client", async () => (await import("./schedulerTestKit")).trpcMock);

import { SchedulerClient } from "./SchedulerClient";

beforeEach(() => {
  resetServer();
  stubBrowserApis();
  window.history.replaceState(null, "", "/activities/scheduler");
});
afterEach(cleanup);

const page = (links: LinkListItem[], returned: string | null) => (
  <ViewerTimeZoneProvider value="Asia/Tokyo">
    <SchedulerClient initialLinks={links} initialUnsent={{ count: 0 }} returned={returned} />
  </ViewerTimeZoneProvider>
);

function show(links: LinkListItem[], returned: string | null = null) {
  server.answers.links = { data: links };
  return render(page(links, returned));
}
const newLink = () => screen.getByRole("button", { name: "New link" });
const connection = (data: object) => {
  server.answers.connection = { data };
};
const NEEDS_PERMISSION = { state: "needs_permission", problem: null };

describe("the list", () => {
  it("groups links under General availability and Specific times", () => {
    show([linkItem(), specificItem({ id: "b" })]);
    expect(screen.getByRole("list", { name: "General availability" })).toHaveTextContent(
      "Intro call",
    );
    expect(screen.getByRole("list", { name: "Specific times" })).toHaveTextContent(
      "Pricing review",
    );
  });

  it("has one New link button when there is nothing yet", async () => {
    show([]);
    expect(screen.getByText(/Create a link so people can book/)).toBeInTheDocument();
    await choose("New link", "Specific times");
    expect(screen.getByText('Editor {"type":"create","kind":"specific"}')).toBeInTheDocument();
  });

  it("opens the editor for either kind and for a stored link", async () => {
    show([linkItem()]);
    await choose("New link", "General availability");
    await press('Editor {"type":"create","kind":"general"}');
    await choose("More actions for Intro call", "Edit");
    expect(screen.getByText(`Editor {"type":"edit","id":"${LINK_ID}"}`)).toBeInTheDocument();
  });

  it("says when the list could not be refreshed", async () => {
    server.answers.links = { data: [linkItem()], isError: true };
    render(page([], null));
    expect(screen.getByText("Intro call")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Your links could not be refreshed.");
    await press("Try again");
    expect(server.refetch).toHaveBeenCalled();
  });
});

describe("the connection", () => {
  it("blocks New link until the calendar is ready, but keeps existing links editable", async () => {
    connection(NEEDS_PERMISSION);
    show([linkItem()]);
    expect(newLink()).toBeDisabled();
    expect(newLink()).toHaveAccessibleDescription(/Connect Google Calendar so invitees/);
    await choose("More actions for Intro call", "Edit");
    expect(screen.getByText(/"type":"edit"/)).toBeInTheDocument();
  });

  it("shows only the reason when blocked with no links", () => {
    connection({ state: "needs_gmail", reason: "imap", problem: null });
    show([]);
    expect(screen.getByText(/your mailbox is IMAP/)).toBeInTheDocument();
    expect(screen.queryByText(/Create a link so people can book/)).not.toBeInTheDocument();
    expect(newLink()).toBeDisabled();
  });

  it("shows the links while Google is still being asked", () => {
    server.answers.connection = {};
    show([linkItem()]);
    expect(screen.getByText("Checking Google Calendar")).toBeInTheDocument();
    expect(screen.getByText("Intro call")).toBeInTheDocument();
    expect(newLink()).toBeDisabled();
  });

  it("names a problem and still allows a new link", () => {
    connection({ state: "ready", problem: "E_SCHED_012" });
    show([linkItem()]);
    expect(screen.getByRole("alert")).toHaveTextContent(/API is not turned on/);
    expect(screen.getByRole("alert")).toHaveTextContent("nobody can book through your links");
    expect(screen.queryByText("Google Calendar connected")).not.toBeInTheDocument();
    expect(newLink()).toBeEnabled();
  });

  it("blocks New link once Google has revoked the account", () => {
    connection({ state: "ready", problem: "E_GMAIL_002" });
    show([linkItem()]);
    expect(newLink()).toBeDisabled();
    expect(newLink()).toHaveAccessibleDescription(/no longer lets Warpdrive/);
  });

  it("says when the check itself failed", async () => {
    server.answers.connection = { isError: true };
    show([linkItem()]);
    expect(screen.getByText(/connection could not be checked/)).toBeInTheDocument();
    await press("Try again");
    expect(server.refetch).toHaveBeenCalled();
  });

  it("moves focus to the links once Send again makes its banner go away", async () => {
    server.answers.unsent = { data: { count: 2 } };
    show([linkItem()]);
    await press("Send again");
    const list = screen.getByRole("list", { name: "General availability" });
    await waitFor(() => expect(document.activeElement).toContainElement(list));
    expect(document.activeElement).not.toBe(document.body);
  });

  it("shows unsent updates only when there are some", () => {
    show([linkItem()]);
    expect(screen.queryByText(/didn't reach Google/)).not.toBeInTheDocument();
    cleanup();
    server.answers.unsent = { data: { count: 2 } };
    show([linkItem()]);
    expect(screen.getByText("2 calendar updates didn't reach Google.")).toBeInTheDocument();
  });
});

describe("coming back from Google", () => {
  const CASES: [string, object, RegExp][] = [
    ["ok", { state: "ready", problem: null }, /You can create booking links now/],
    ["ok", NEEDS_PERMISSION, /did not give Warpdrive access/],
    ["sync_not_queued", { state: "ready", problem: null }, /mail sync could not be started/],
    ["sync_not_queued", NEEDS_PERMISSION, /did not give Warpdrive access/],
    ["error", NEEDS_PERMISSION, /could not be connected/],
  ];
  it.each(CASES)("after %s with %j", (returned, state, message) => {
    window.history.replaceState(null, "", `/activities/scheduler?connect=${returned}`);
    connection(state);
    const { rerender } = show([], returned);
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(window.location.search).toBe("");
    rerender(page([], null));
    expect(screen.getByText(message)).toBeInTheDocument();
  });

  it("claims nothing for a status it does not know, or while still checking", () => {
    show([], "whatever");
    expect(screen.queryByRole("status", { name: "Google Calendar" })).not.toBeInTheDocument();
    cleanup();
    server.answers.connection = {};
    show([], "ok");
    expect(screen.queryByText(/You can create booking links now/)).not.toBeInTheDocument();
  });
});
