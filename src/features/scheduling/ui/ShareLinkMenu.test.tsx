// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import {
  BOOKING_URL,
  LINK_ID,
  linkItem,
  resetServer,
  server,
  specificItem,
  stubBrowserApis,
} from "./schedulerTestKit";
import {
  actions,
  DEAL_ID,
  heldShare,
  offerATime,
  openMenu,
  SHARED_URL,
  withZone,
} from "./shareTestKit";

vi.mock("../actions", async () => (await import("./shareTestKit")).actions);
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("next/navigation", () => ({ unstable_isUnrecognizedActionError: () => false }));
vi.mock("@/lib/trpc-client", async () => (await import("./schedulerTestKit")).trpcMock);

import { ShareLinkMenu } from "./ShareLinkMenu";

const onPicked = vi.fn();

beforeEach(() => {
  resetServer();
  stubBrowserApis();
  actions.shareLinkAction.mockResolvedValue({ ok: true, value: { url: SHARED_URL } });
  actions.createLinkAction.mockResolvedValue({
    ok: true,
    value: { id: "new-link", name: "Pricing review", url: BOOKING_URL },
  });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const props = { appearance: "deal", dealId: DEAL_ID, personId: null, onPicked } as const;
const show = () => render(withZone(<ShareLinkMenu {...props} />));
const item = (name: string | RegExp) => screen.getByRole("menuitem", { name });

describe("ShareLinkMenu, what it lists", () => {
  it("asks for nothing until it is opened, then says it is loading", async () => {
    server.answers.links = {};
    show();
    expect(server.asked).not.toHaveBeenCalled();
    await openMenu();
    expect(screen.getByRole("status")).toHaveTextContent("Loading your links");
  });

  it("lists general links by name and length, and specific ones that can be booked", async () => {
    server.answers.links = {
      data: [
        linkItem(),
        specificItem({ id: "s1" }),
        specificItem({ id: "s2", meetingName: "Booked one", bookedFor: "2027-01-05T10:00:00Z" }),
        specificItem({ id: "s3", meetingName: "Used up", openCount: 0 }),
      ],
    };
    show();
    await openMenu();
    expect(item(/Intro call/)).toHaveTextContent("30 min");
    expect(screen.getByRole("group", { name: "Specific times" })).toHaveTextContent("Pricing");
    expect(screen.queryByText("Booked one")).toBeNull();
    expect(screen.queryByText("Used up")).toBeNull();
    expect(item("Manage links")).toHaveAttribute("href", "/activities/scheduler");
  });

  it("says there are no links and still offers both actions", async () => {
    show();
    await openMenu();
    expect(screen.getByText("No booking links yet.")).toBeInTheDocument();
    expect(item("Offer specific times")).toBeInTheDocument();
    expect(item("Manage links")).toHaveAttribute("href", "/activities/scheduler");
  });

  it.each([
    ["not connected", { state: "needs_permission", problem: null }],
    ["lost", { state: "ready", problem: ERROR_IDS.GMAIL_GRANT_REVOKED }],
  ])("points to the scheduler page when the calendar is %s", async (_, connection) => {
    server.answers.connection = { data: connection };
    show();
    await openMenu();
    expect(item("Connect Google Calendar")).toHaveAttribute("href", "/activities/scheduler");
    expect(screen.queryByRole("menuitem", { name: "Offer specific times" })).toBeNull();
  });

  it("says the links could not be loaded and tries again without closing", async () => {
    server.answers.links = { isError: true };
    show();
    await openMenu();
    expect(screen.getByRole("alert")).toHaveTextContent("Your links could not be loaded.");
    await userEvent.click(item("Try again"));
    expect(server.refetch).toHaveBeenCalled();
    expect(item("Manage links")).toBeInTheDocument();
  });
});

describe("ShareLinkMenu, choosing a link", () => {
  beforeEach(() => {
    server.answers.links = { data: [linkItem()] };
  });

  async function chooseIntro(): Promise<void> {
    await openMenu();
    await userEvent.click(item(/Intro call/));
  }

  it("shares it with the record and hands over its address and name", async () => {
    show();
    await chooseIntro();
    await waitFor(() =>
      expect(onPicked).toHaveBeenCalledWith({ url: SHARED_URL, name: "Intro call" }),
    );
    expect(actions.shareLinkAction).toHaveBeenCalledWith(
      { linkId: LINK_ID, dealId: DEAL_ID, personId: null },
      "csrf",
    );
  });

  it("shows that it is waiting and ignores a second click", async () => {
    actions.shareLinkAction.mockReturnValue(new Promise(() => {}));
    show();
    await chooseIntro();
    const trigger = screen.getByRole("button", { name: "Meeting scheduler" });
    expect(trigger).toHaveAttribute("aria-busy", "true");
    await userEvent.click(trigger);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(actions.shareLinkAction).toHaveBeenCalledTimes(1);
  });

  it("says why a link could not be shared and what to do", async () => {
    actions.shareLinkAction.mockResolvedValue({
      ok: false,
      error: { id: ERROR_IDS.SCHED_LINK_NOT_FOUND },
    });
    show();
    await chooseIntro();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      `This link was deleted. Choose another one. (${ERROR_IDS.SCHED_LINK_NOT_FOUND})`,
    );
    expect(onPicked).not.toHaveBeenCalled();
  });

  it("hands nothing over once it has left the page", async () => {
    const answer = heldShare();
    const view = show();
    await chooseIntro();
    view.unmount();
    await answer();
    expect(onPicked).not.toHaveBeenCalled();
  });
});

describe("ShareLinkMenu, offering specific times", () => {
  async function offer(): Promise<void> {
    show();
    await openMenu();
    await userEvent.click(item("Offer specific times"));
    await offerATime("Pricing review");
  }

  it("creates a specific link and shares it with the record", async () => {
    await offer();
    await waitFor(() =>
      expect(onPicked).toHaveBeenCalledWith({ url: SHARED_URL, name: "Pricing review" }),
    );
    expect(actions.createLinkAction).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "specific" }),
      "csrf",
    );
    expect(actions.shareLinkAction).toHaveBeenCalledWith(
      { linkId: "new-link", dealId: DEAL_ID, personId: null },
      "csrf",
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says the link exists when only sharing it failed, and does not make another", async () => {
    actions.shareLinkAction.mockResolvedValue({ ok: false, error: { id: "E_DB_001" } });
    await offer();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The link was created. Share it from the Meeting scheduler menu.",
    );
    expect(screen.queryByLabelText("Meeting name")).toBeNull();
    expect(actions.createLinkAction).toHaveBeenCalledTimes(1);
  });
});
