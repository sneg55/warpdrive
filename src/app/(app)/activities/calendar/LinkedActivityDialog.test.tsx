// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { EditableActivity } from "@/features/activities/getForEdit";

const nav = vi.hoisted(() => ({ query: "", replace: vi.fn(), refresh: vi.fn() }));
const deleteActivityAction = vi.hoisted(() => vi.fn());
const completeActivityAction = vi.hoisted(() => vi.fn());
const promptAfterDone = vi.hoisted(() =>
  vi.fn<(links: object, onCreated: () => void) => boolean>(),
);

vi.mock("next/navigation", () => ({
  usePathname: () => "/activities/calendar",
  useSearchParams: () => new URLSearchParams(nav.query),
  useRouter: () => ({ replace: nav.replace, refresh: nav.refresh }),
}));
vi.mock("@/features/activities/actions", () => ({
  editActivityAction: vi.fn(),
  deleteActivityAction,
  completeActivityAction,
}));
vi.mock("@/features/activities/followUpAfterDone", async () => ({
  ...(await import("@/features/activities/followUpLinks")),
  useFollowUpAfterDone: () => promptAfterDone,
}));
vi.mock("@/features/scheduling/actions", () => ({ resendInviteAction: vi.fn() }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    activities: {
      listTypes: { useQuery: () => ({ data: [{ id: "t1", key: "meeting", name: "Meeting" }] }) },
      dayLoad: { useQuery: () => ({ data: undefined }) },
    },
    scheduling: { bookingForActivity: { useQuery: () => ({ data: null, isError: false }) } },
    useUtils: () => ({
      activities: {
        dayLoad: { invalidate: () => Promise.resolve() },
        listRows: { invalidate: () => Promise.resolve() },
      },
    }),
  },
}));

import { hydratePage } from "@/test/hydrationMismatch";
import { LinkedActivityDialog } from "./LinkedActivityDialog";

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
});
beforeEach(() => {
  nav.query = "view=month&activity=a1&d=2030-01-08";
  deleteActivityAction.mockResolvedValue({ ok: true, value: { id: "a1" } });
  completeActivityAction.mockResolvedValue({ ok: true, value: { id: "a1" } });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const ACTIVITY: EditableActivity = {
  id: "a1",
  typeId: "t1",
  subject: "Intro call with Jane Doe",
  priority: null,
  dueAt: "2030-01-08T10:00:00.000Z",
  allDay: false,
  endAt: null,
  durationMinutes: 30,
  location: null,
  note: null,
  videoCallUrl: null,
  assigneeId: "u1",
  done: false,
  dealId: "d1",
  personId: "p-hidden",
  orgId: null,
  guestPersonIds: [],
  participantUserIds: [],
  dealTitle: "Acme",
  personName: null,
  orgName: null,
};
const GONE = "This activity no longer exists.";
const WITHOUT_ACTIVITY = "/activities/calendar?view=month&d=2030-01-08";

it("opens the activity's edit dialog", () => {
  render(<LinkedActivityDialog activity={ACTIVITY} />);
  expect(screen.getByRole("dialog", { name: "Edit activity" })).toBeInTheDocument();
  expect(screen.getByLabelText("Subject")).toHaveValue("Intro call with Jane Doe");
});

it("says the activity no longer exists", () => {
  render(<LinkedActivityDialog activity={null} />);
  expect(screen.getByRole("dialog", { name: GONE })).toBeInTheDocument();
});

it.each([
  ["the edit dialog", ACTIVITY, "Cancel"],
  ["the message", null, "Back to calendar"],
])("closing %s removes only the activity from the address", async (_, activity, button) => {
  render(<LinkedActivityDialog activity={activity} />);

  await userEvent.click(screen.getByRole("button", { name: button }));

  expect(nav.replace).toHaveBeenCalledExactlyOnceWith(WITHOUT_ACTIVITY, { scroll: false });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("leaves a bare address when there was no other parameter", async () => {
  nav.query = "activity=a1";
  render(<LinkedActivityDialog activity={null} />);

  await userEvent.keyboard("{Escape}");

  expect(nav.replace).toHaveBeenCalledExactlyOnceWith("/activities/calendar", { scroll: false });
});

it("does not call the user's own delete a missing activity while the calendar reloads", async () => {
  const { rerender } = render(<LinkedActivityDialog activity={ACTIVITY} />);

  await userEvent.click(screen.getByRole("button", { name: "Delete" }));
  rerender(<LinkedActivityDialog activity={null} />);

  expect(nav.refresh).toHaveBeenCalled();
  expect(nav.replace).toHaveBeenCalledOnce();
  expect(screen.queryByText(GONE)).not.toBeInTheDocument();
});

it("offers a follow-up after Mark as done, without a person the user cannot see", async () => {
  promptAfterDone.mockReturnValue(true);
  render(<LinkedActivityDialog activity={ACTIVITY} />);

  await userEvent.click(screen.getByRole("button", { name: "Mark as done" }));

  expect(promptAfterDone.mock.calls[0]?.[0]).toMatchObject({ dealId: "d1", personId: null });
  expect(nav.replace).toHaveBeenCalledOnce();
});

it("opens a linked activity at the visitor's time when no profile zone is stored", () => {
  const environment = { serverZone: "UTC", clientZone: "America/New_York" };
  const page = hydratePage(<LinkedActivityDialog activity={ACTIVITY} />, environment);
  expect(screen.getByLabelText("Start time")).toHaveValue("05:00");
  expect(page.errors).toEqual([]);
  page.close();
  vi.unstubAllEnvs();
});
