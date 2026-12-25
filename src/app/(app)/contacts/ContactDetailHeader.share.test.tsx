// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
vi.mock("@/features/contacts/ContactFollowersButton", () => ({
  ContactFollowersButton: () => null,
}));
vi.mock("@/features/contacts/ContactLabelsControl", () => ({ ContactLabelsControl: () => null }));
vi.mock("./ContactActionsMenu", () => ({ ContactActionsMenu: () => null }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("next/navigation", () => ({ unstable_isUnrecognizedActionError: () => false }));

import { OrganizationDetailHeader, PersonDetailHeader } from "./ContactDetailHeader";

const props = {
  entityId: "p1",
  name: "Sofia",
  labels: [],
  followers: [],
  isFollowedBySelf: false,
  canMerge: false,
  canDelete: false,
  onMerge: () => {},
};

beforeEach(() => {
  resetServer();
  stubBrowserApis();
  server.answers.links = { data: [linkItem()] };
  actions.shareLinkAction.mockResolvedValue({ ok: true, value: { url: SHARED_URL } });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("contact headers, meeting scheduler", () => {
  it("copies a link shared with the person only", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<PersonDetailHeader {...props} />);
    await openMenu();
    await user.click(screen.getByRole("menuitem", { name: /Intro call/ }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(SHARED_URL));
    expect(actions.shareLinkAction).toHaveBeenCalledWith(
      expect.objectContaining({ dealId: null, personId: "p1" }),
      "csrf",
    );
    expect(toast.success).toHaveBeenCalledWith(
      "Link copied. Meetings booked with it are added to this person.",
    );
  });

  it("shows its label only when the header has room for it", () => {
    render(<PersonDetailHeader {...props} />);
    const button = screen.getByRole("button", { name: "Meeting scheduler" });

    expect(within(button).getByText("Meeting scheduler")).toHaveClass(
      "sr-only",
      "@min-[36rem]:not-sr-only",
    );
  });

  it("gives an organization no button", () => {
    render(<OrganizationDetailHeader {...props} />);
    expect(screen.queryByRole("button", { name: "Meeting scheduler" })).toBeNull();
  });
});
