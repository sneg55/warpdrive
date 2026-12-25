// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ManagePage } from "./ManagePage";
import {
  bookedAnswer,
  bookingView,
  doneAnswer,
  MANAGE_TOKEN,
  NINE,
  networkDown,
  OPEN_WINDOW,
  pickTime,
  refusal,
  renderPage,
  slotsAnswer,
  stubApi,
  TEN,
} from "./publicPageTestKit";

vi.mock("@/lib/browserTimeZone", () => ({ browserTimeZone: () => "Europe/Berlin" }));

beforeEach(() => {
  vi.spyOn(navigator, "language", "get").mockReturnValue("en-GB");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const MOVED = { ...bookingView, startsAt: TEN, endsAt: "2030-01-08T09:30:00.000Z" };
const MOVE = "Move to Tue 8 January, 10:00";
const TUESDAY = /January 8th/;

function open(answers: Partial<Parameters<typeof stubApi>[0]> = {}, view = bookingView) {
  const api = stubApi({ slots: slotsAnswer([NINE, TEN]), ...answers });
  renderPage(<ManagePage token={MANAGE_TOKEN} view={view} window={OPEN_WINDOW} />);
  return api;
}

const press = async (name: string) => userEvent.click(await screen.findByRole("button", { name }));

async function move(): Promise<void> {
  await press("Reschedule");
  await pickTime(TUESDAY, "10:00");
  await press(MOVE);
}

async function confirmCancel(): Promise<void> {
  await press("Cancel meeting");
  const dialog = await screen.findByRole("alertdialog", { name: "Cancel this meeting?" });
  await userEvent.click(within(dialog).getByRole("button", { name: "Cancel meeting" }));
}

describe("ManagePage", () => {
  it("shows the meeting and sends nothing on load", async () => {
    const api = open();
    expect(await screen.findByText("Tue 8 January 2030, 09:00 to 09:30")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Intro call" })).toBeVisible();
    expect(screen.getByText("Europe/Berlin (UTC+1)")).toBeVisible();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(api.sent).toEqual([]);
  });

  it("asks before cancelling, and sends nothing if the invitee keeps the meeting", async () => {
    const api = open({ write: doneAnswer });
    await press("Cancel meeting");
    await screen.findByRole("alertdialog", { name: "Cancel this meeting?" });
    await press("Keep meeting");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(api.sent).toEqual([]);
  });

  it.each([
    [true, "Nick Sawinyh will be told, and the meeting will be removed from both calendars."],
    [false, "The meeting will be removed from both calendars."],
  ])("promises to tell the host only if someone is told (%s)", async (hostIsTold, question) => {
    open({}, { ...bookingView, hostIsTold });
    await press("Cancel meeting");
    expect(await screen.findByRole("alertdialog")).toHaveAccessibleDescription(question);
  });

  it("cancels once confirmed and shows the new state without a reload", async () => {
    const api = open({ write: doneAnswer });
    await confirmCancel();
    expect(await screen.findByText("This meeting was cancelled.")).toBeVisible();
    expect(api.writes()).toEqual([
      expect.objectContaining({ path: `/api/booking/manage/${MANAGE_TOKEN}/cancel` }),
    ]);
    expect(screen.queryByRole("button", { name: "Reschedule" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancel meeting" })).toBeNull();
  });

  it("moves the meeting through the manage routes and shows the new time", async () => {
    const api = open({ write: bookedAnswer(MOVED) });
    await move();
    expect(await screen.findByText("Tue 8 January 2030, 10:00 to 10:30")).toBeVisible();
    expect(screen.getByText("Your meeting has been moved.")).toBeVisible();
    expect(api.reads()[0]?.path).toBe(`/api/booking/manage/${MANAGE_TOKEN}/slots`);
    expect(api.writes()).toEqual([
      expect.objectContaining({
        path: `/api/booking/manage/${MANAGE_TOKEN}/reschedule`,
        body: { start: TEN },
      }),
    ]);
    expect(screen.getByRole("button", { name: "Reschedule" })).toBeVisible();
  });

  it("does not offer the time the meeting already has", async () => {
    open();
    await press("Reschedule");
    await userEvent.click(await screen.findByRole("button", { name: TUESDAY }));
    expect(await screen.findByRole("button", { name: "10:00" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "09:00" })).toBeNull();
  });

  it("goes back to the times when the new one was just taken", async () => {
    const api = open({ write: refusal("E_SCHED_004", 409) });
    await move();
    expect(await screen.findByText("That time was just taken. Pick another one.")).toBeVisible();
    await waitFor(() => expect(api.reads()).toHaveLength(2));
    expect(screen.queryByRole("button", { name: "10:00" })).toBeNull();
  });

  it.each([
    ["E_SCHED_008", "This meeting was cancelled."],
    ["E_SCHED_009", "This meeting has already started."],
  ])("drops both buttons when a change is refused with %s", async (id, copy) => {
    open({ write: refusal(id, 409) });
    await confirmCancel();
    expect(await screen.findByText(copy)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Cancel meeting" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reschedule" })).toBeNull();
  });

  it("learns from the slots call that the meeting was cancelled elsewhere", async () => {
    open({ slots: refusal("E_SCHED_008", 409) });
    await press("Reschedule");
    expect(await screen.findByText("This meeting was cancelled.")).toBeVisible();
    expect(screen.queryByRole("grid")).toBeNull();
  });

  it("keeps Cancel within reach when new times cannot be read", async () => {
    open({ slots: refusal("E_SCHED_003", 404) });
    await press("Reschedule");
    expect(await screen.findByText("This booking link isn't available right now.")).toBeVisible();
    await press("Keep the current time");
    expect(await screen.findByRole("button", { name: "Cancel meeting" })).toBeVisible();
  });

  it("says a failed cancellation did not go through and lets the invitee retry", async () => {
    const api = open({ write: networkDown });
    await confirmCancel();
    expect(await screen.findByText("Something went wrong. Try again.")).toBeVisible();
    api.answers.write = doneAnswer;
    await confirmCancel();
    expect(await screen.findByText("This meeting was cancelled.")).toBeVisible();
    expect(screen.queryByText("Something went wrong. Try again.")).toBeNull();
  });

  it("keeps the chosen time after a failed move so the same one can be sent again", async () => {
    const api = open({ write: networkDown });
    await move();
    expect(await screen.findByText("Something went wrong. Try again.")).toBeVisible();
    api.answers.write = bookedAnswer(MOVED);
    await press(MOVE);
    expect(await screen.findByText("Your meeting has been moved.")).toBeVisible();
  });

  const closed = { ...bookingView, canReschedule: false, canCancel: false };
  it.each([
    [
      "the meeting has started",
      { ...closed, startsAt: "2020-01-08T08:00:00.000Z" },
      "This meeting has already started.",
    ],
    ["the meeting was cancelled", { ...closed, cancelled: true }, "This meeting was cancelled."],
  ])("says why nothing can be changed when %s", async (_name, view, copy) => {
    open({}, view);
    expect(await screen.findByText(copy)).toBeVisible();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("says why only Cancel is left when the link is gone", async () => {
    open({}, { ...bookingView, canReschedule: false });
    expect(await screen.findByRole("button", { name: "Cancel meeting" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Reschedule" })).toBeNull();
    expect(
      screen.getByText(
        "This meeting can't be moved, because its booking link is no longer available.",
      ),
    ).toBeVisible();
  });
});
