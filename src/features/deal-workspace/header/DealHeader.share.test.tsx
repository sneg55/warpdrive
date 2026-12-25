// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DealWorkspace } from "@/features/deal-workspace/summaryRepo";
import {
  linkItem,
  resetServer,
  server,
  stubBrowserApis,
} from "@/features/scheduling/ui/schedulerTestKit";
import { actions, openMenu, SHARED_URL } from "@/features/scheduling/ui/shareTestKit";

vi.mock("@/features/scheduling/actions", async () => {
  return (await import("@/features/scheduling/ui/shareTestKit")).actions;
});
vi.mock("@/lib/trpc-client", async () => {
  return (await import("@/features/scheduling/ui/schedulerTestKit")).trpcMock;
});
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/features/deal-workspace/actions", () => ({}));
vi.mock("@/features/deal-workspace/DealCloseActions", () => ({ DealCloseActions: () => null }));
vi.mock("./DealActionsMenu", () => ({ DealActionsMenu: () => null }));
vi.mock("./EditableTitle", () => ({ EditableTitle: () => null }));
vi.mock("./OwnerBlock", () => ({ OwnerBlock: () => null }));
vi.mock("./FollowersButton", () => ({ FollowersButton: () => null }));
vi.mock("./BlockVisibilityButton", () => ({ BlockVisibilityButton: () => null }));
vi.mock("./StageSelector", () => ({ StageSelector: () => null }));
vi.mock("./PipelineBreadcrumb", () => ({ PipelineBreadcrumb: () => null }));
vi.mock("@/features/presence/ui/PresenceBar", () => ({ PresenceBar: () => null }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("next/navigation", () => ({ unstable_isUnrecognizedActionError: () => false }));

import { DealHeader } from "./DealHeader";

const workspace = (archivedAt: Date | null) =>
  ({
    deal: { id: "d1", archivedAt, updatedAt: new Date("2026-07-02T00:00:00Z"), status: "open" },
    stageProgress: { chips: [] },
  }) as unknown as DealWorkspace;

const header = (archivedAt: Date | null = null) => (
  <DealHeader
    workspace={workspace(archivedAt)}
    selfActorId="u1"
    canChangeOwner
    canDelete
    assignableUsers={[]}
    isHidden={() => false}
    toggle={() => {}}
    scheduleFollowUpAfterWon={false}
  />
);

const writeText = vi.fn<(text: string) => Promise<void>>();

beforeEach(() => {
  resetServer();
  stubBrowserApis();
  server.answers.links = { data: [linkItem()] };
  actions.shareLinkAction.mockResolvedValue({ ok: true, value: { url: SHARED_URL } });
  writeText.mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

async function choose(): Promise<void> {
  const user = userEvent.setup();
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  render(header());
  await openMenu();
  await user.click(screen.getByRole("menuitem", { name: /Intro call/ }));
}

describe("DealHeader, meeting scheduler", () => {
  it("copies a link shared with the deal only, and says where bookings go", async () => {
    await choose();
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(SHARED_URL));
    expect(actions.shareLinkAction).toHaveBeenCalledWith(
      expect.objectContaining({ dealId: "d1", personId: null }),
      "csrf",
    );
    expect(toast.success).toHaveBeenCalledWith(
      "Link copied. Meetings booked with it are added to this deal.",
    );
  });

  it("offers a Copy button when the browser refuses the copy", async () => {
    writeText.mockRejectedValueOnce(new DOMException("blocked", "NotAllowedError"));
    await choose();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Your browser did not copy the link.");
    expect(screen.getByText(SHARED_URL)).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Copy" }));

    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(writeText).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("drops the old copy message when the menu is opened again", async () => {
    writeText.mockRejectedValueOnce(new DOMException("blocked", "NotAllowedError"));
    await choose();
    await screen.findByRole("alert");

    act(() => screen.getByRole("button", { name: "Meeting scheduler" }).focus());
    await userEvent.keyboard("{Enter}");
    await screen.findByRole("menu");

    expect(screen.queryByText("Your browser did not copy the link.", { exact: false })).toBeNull();
  });

  it("shows its label only when the header is wide, and names itself in a tooltip", async () => {
    render(header());
    const button = screen.getByRole("button", { name: "Meeting scheduler" });
    expect(within(button).getByText("Meeting scheduler")).toHaveClass(
      "sr-only",
      "@min-[68rem]:not-sr-only",
    );

    await userEvent.tab();

    expect(button).toHaveFocus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Meeting scheduler");
  });

  it("has no button on an archived deal", () => {
    render(header(new Date("2026-11-18T10:00:00Z")));
    expect(screen.queryByRole("button", { name: "Meeting scheduler" })).toBeNull();
  });
});
