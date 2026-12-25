// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { linkItem, resetServer, server, stubBrowserApis } from "./schedulerTestKit";
import { actions, offerATime, openMenu, SHARED_URL, withZone } from "./shareTestKit";

vi.mock("../actions", async () => (await import("./shareTestKit")).actions);
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("next/navigation", () => ({ unstable_isUnrecognizedActionError: () => false }));
vi.mock("@/lib/trpc-client", async () => (await import("./schedulerTestKit")).trpcMock);

import { ShareLinkMenu } from "./ShareLinkMenu";

const PAUSED = "Until this is fixed, nobody can book through your links.";

beforeEach(() => {
  resetServer();
  stubBrowserApis();
  server.answers.links = { data: [linkItem()] };
  actions.shareLinkAction.mockResolvedValue({ ok: true, value: { url: SHARED_URL } });
  actions.createLinkAction.mockResolvedValue({
    ok: true,
    value: { id: "new-link", name: "Pricing review", url: SHARED_URL },
  });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const show = () =>
  render(
    withZone(
      <ShareLinkMenu appearance="toolbar" dealId={null} personId={null} onPicked={() => {}} />,
    ),
  );
const trigger = () => screen.getByRole("button", { name: "Meeting scheduler" });

async function offer(): Promise<void> {
  show();
  await openMenu();
  await userEvent.click(screen.getByRole("menuitem", { name: "Offer specific times" }));
  await screen.findByRole("button", { name: "Next week" });
}

describe("ShareLinkMenu, after the link editor closes", () => {
  it("returns focus to its button on Escape", async () => {
    await offer();
    await userEvent.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("button", { name: "Next week" })).toBeNull());
    await waitFor(() => expect(trigger()).toHaveFocus());
  });

  it("returns focus to its button after Save", async () => {
    show();
    await openMenu();
    await userEvent.click(screen.getByRole("menuitem", { name: "Offer specific times" }));
    await offerATime("Pricing review");

    await waitFor(() => expect(actions.shareLinkAction).toHaveBeenCalled());
    await waitFor(() => expect(trigger()).toHaveFocus());
  });
});

describe("ShareLinkMenu, what it can be trusted for", () => {
  it("reads links and the connection fresh on each open", async () => {
    show();
    await openMenu();

    expect(server.staleTimes.get("links")).toBe(0);
    expect(server.staleTimes.get("connection")).toBe(0);
  });

  it("says links will not work while the calendar is disconnected", async () => {
    server.answers.connection = { data: { state: "needs_permission", problem: null } };
    show();
    await openMenu();

    const paused = screen.getByText(PAUSED);
    const connect = screen.getByRole("menuitem", { name: "Connect Google Calendar" });
    expect(paused.compareDocumentPosition(connect)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getByRole("menuitem", { name: /Intro call/ })).not.toHaveAttribute(
      "data-disabled",
    );
  });

  it("says nothing of the kind while it is connected", async () => {
    show();
    await openMenu();

    expect(screen.queryByText(PAUSED)).toBeNull();
  });
});
