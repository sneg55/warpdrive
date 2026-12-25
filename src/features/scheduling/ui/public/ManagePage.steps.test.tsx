// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ManagePage } from "./ManagePage";
import {
  bookedAnswer,
  bookingView,
  MANAGE_TOKEN,
  NINE,
  OPEN_WINDOW,
  pickTime,
  press,
  refusal,
  renderPage,
  settle,
  slotsAnswer,
  stubApi,
  TEN,
  travel,
} from "./publicPageTestKit";

vi.mock("@/lib/browserTimeZone", () => ({ browserTimeZone: () => "Europe/Berlin" }));

beforeEach(() => {
  vi.spyOn(navigator, "language", "get").mockReturnValue("en-GB");
  window.history.pushState(null, "", "/booking/x");
});
afterEach(async () => {
  cleanup();
  await settle();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const TUESDAY = /January 8th/;
const MOVE = "Move to Tue 8 January, 10:00";
const MOVED = { ...bookingView, startsAt: TEN, endsAt: "2030-01-08T09:30:00.000Z" };

function open(answers: Partial<Parameters<typeof stubApi>[0]> = {}, view = bookingView) {
  const api = stubApi({ slots: slotsAnswer([NINE, TEN]), ...answers });
  renderPage(<ManagePage token={MANAGE_TOKEN} view={view} window={OPEN_WINDOW} />);
  return api;
}

async function checkMove(): Promise<void> {
  await press("Reschedule");
  await pickTime(TUESDAY, "10:00");
  await screen.findByRole("button", { name: MOVE });
}

describe("ManagePage and the browser's back button", () => {
  it("goes back from the check to the times, and forward to the check", async () => {
    open();
    await checkMove();
    await travel("back");
    expect(await screen.findByRole("heading", { name: "Pick a time" })).toHaveFocus();
    await travel("forward");
    expect(await screen.findByRole("button", { name: MOVE })).toBeVisible();
    expect(window.location.pathname).toBe("/booking/x");
  });

  it("never brings the check back after the meeting moved", async () => {
    open({ write: bookedAnswer(MOVED) });
    await checkMove();
    await press(MOVE);
    await screen.findByText("Your meeting has been moved.");
    await settle();
    await travel("forward");
    expect(screen.getByText("Your meeting has been moved.")).toBeVisible();
    expect(screen.queryByRole("button", { name: MOVE })).toBeNull();
  });
});

describe("ManagePage focus and messages", () => {
  it.each([
    ["the times", () => press("Reschedule")],
    ["the check", checkMove],
  ])("returns focus to Reschedule when the current time is kept from %s", async (_name, go) => {
    open();
    await go();
    await press("Keep the current time");
    expect(await screen.findByRole("button", { name: "Reschedule" })).toHaveFocus();
    await settle();
    expect(screen.getByRole("button", { name: "Reschedule" })).toHaveFocus();
  });

  it("does not take focus when the page opens", async () => {
    open();
    await screen.findByRole("button", { name: "Reschedule" });
    expect(document.body).toHaveFocus();
  });

  it("keeps the move going when the new time was taken and the reload fails", async () => {
    const api = open({ write: refusal("E_SCHED_004", 409) });
    await checkMove();
    api.answers.slots = refusal("E_SCHED_003", 404);
    await press(MOVE);
    expect(await screen.findByText("This booking link isn't available right now.")).toBeVisible();
    expect(screen.getByText("January 2030")).toBeVisible();
    api.answers.slots = slotsAnswer([NINE, TEN, "2030-01-08T10:00:00.000Z"]);
    await press("Try again");
    await pickTime(TUESDAY, "11:00");
    expect(await screen.findByRole("button", { name: /^Move to/ })).toBeVisible();
  });

  it("says a cancelled meeting was cancelled even after its time has passed", async () => {
    const past = { startsAt: "2020-01-08T08:00:00.000Z", endsAt: "2020-01-08T08:30:00.000Z" };
    open({}, { ...bookingView, ...past, canReschedule: false, canCancel: false, cancelled: true });
    expect(await screen.findByText("This meeting was cancelled.")).toBeVisible();
    expect(screen.queryByText("This meeting has already started.")).toBeNull();
  });

  it("does not promise a minute's wait when changes hit the hourly limit", async () => {
    open({ write: refusal("E_SCHED_018", 429) });
    await press("Cancel meeting");
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel meeting" }));
    expect(
      await screen.findByText("Too many attempts from your network. Try again later."),
    ).toBeVisible();
  });
});
