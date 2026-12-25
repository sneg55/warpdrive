// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UpcomingMeeting } from "@/features/scheduling/upcomingMeetings";
import type { ActionResult } from "@/types/actionResult";

const upcomingMeetingsAction = vi.hoisted(() =>
  vi.fn<(args: { activityIds: string[] }, csrf: string) => Promise<unknown>>(),
);
vi.mock("@/features/scheduling/actions", () => ({ upcomingMeetingsAction }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));

import { ActivityBulkBar } from "./ActivityBulkBar";

const onDelete = vi.fn();
const answer = (value: UpcomingMeeting[]): ActionResult<UpcomingMeeting[]> => ({ ok: true, value });

beforeEach(() => {
  upcomingMeetingsAction.mockResolvedValue(answer([]));
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const bar = (ids: string[]) => (
  <ActivityBulkBar
    selected={new Set(ids)}
    progress={null}
    onClear={vi.fn()}
    onMarkDone={vi.fn()}
    onDelete={onDelete}
  />
);
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));

describe("deleting the selected activities", () => {
  it("deletes at once when none of them is a booked meeting", async () => {
    render(bar(["a1", "a2"]));
    await press("Delete");

    expect(upcomingMeetingsAction).toHaveBeenCalledExactlyOnceWith(
      { activityIds: ["a1", "a2"] },
      "csrf",
    );
    expect(onDelete).toHaveBeenCalledExactlyOnceWith(["a1", "a2"]);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("first says which invitees are emailed, and deletes once that is confirmed", async () => {
    upcomingMeetingsAction.mockResolvedValue(answer([{ inviteeName: "Jane Doe", invite: "sent" }]));
    render(bar(["a1", "a2"]));
    await press("Delete");

    const dialog = await screen.findByRole("alertdialog", { name: "Delete 2 activities?" });
    expect(dialog).toHaveTextContent(
      "These activities include a booked meeting. Deleting it cancels the meeting and emails Jane Doe. This cannot be undone.",
    );
    expect(onDelete).not.toHaveBeenCalled();

    await userEvent.click(within(dialog).getByRole("button", { name: "Delete activities" }));
    expect(onDelete).toHaveBeenCalledExactlyOnceWith(["a1", "a2"]);
  });

  it("deletes nothing when that is not confirmed", async () => {
    upcomingMeetingsAction.mockResolvedValue(answer([{ inviteeName: "Jane Doe", invite: "sent" }]));
    render(bar(["a1"]));
    await press("Delete");

    const dialog = await screen.findByRole("alertdialog", { name: "Delete 1 activity?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("deletes what was checked, not what was ticked in the meantime", async () => {
    let release: (value: unknown) => void = () => undefined;
    upcomingMeetingsAction.mockReturnValue(new Promise((resolve) => (release = resolve)));
    const { rerender } = render(bar(["a1"]));
    await press("Delete");
    expect(screen.getByRole("button", { name: "Delete" })).toBeDisabled();

    rerender(bar(["a1", "a2"]));
    release(answer([{ inviteeName: "Jane Doe", invite: "sent" }]));

    const dialog = await screen.findByRole("alertdialog", { name: "Delete 1 activity?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete activity" }));
    expect(onDelete).toHaveBeenCalledExactlyOnceWith(["a1"]);
  });

  it("deletes nothing when the selection was cleared while it was checking", async () => {
    let release: (value: unknown) => void = () => undefined;
    upcomingMeetingsAction.mockReturnValue(new Promise((resolve) => (release = resolve)));
    const { unmount } = render(bar(["a1"]));
    await press("Delete");
    unmount();
    release(answer([]));
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(onDelete).not.toHaveBeenCalled();
  });

  it("warns in general when it could not check, and still lets the user go on", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    upcomingMeetingsAction.mockRejectedValue(new TypeError("offline"));
    render(bar(["a1", "a2"]));
    await press("Delete");

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent(
      "Could not check whether any of these is a meeting booked through a link. Deleting an upcoming one cancels it and emails the invitee.",
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete activities" }));
    expect(onDelete).toHaveBeenCalledExactlyOnceWith(["a1", "a2"]);
  });
});
