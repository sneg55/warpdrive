// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingPage } from "./BookingPage";
import { ManagePage } from "./ManagePage";
import {
  bookedAnswer,
  bookingView,
  fillForm,
  linkView,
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
  TOKEN,
  travel,
} from "./publicPageTestKit";
import { useStepHistory } from "./useStepHistory";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/browserTimeZone", () => ({ browserTimeZone: () => "Europe/Berlin" }));

beforeEach(() => {
  vi.spyOn(navigator, "language", "get").mockReturnValue("en-GB");
  window.history.pushState(null, "", "/book/x");
});
afterEach(async () => {
  cleanup();
  await settle();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function travelBeforeReactRenders(): void {
  vi.spyOn(window.history, "back").mockImplementation(() => {
    window.history.replaceState(null, "");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
}

const TUESDAY = /January 8th/;
const TAKEN = "That time was just taken. Pick another one.";
const MOVED = { ...bookingView, startsAt: TEN, endsAt: "2030-01-08T09:30:00.000Z" };

async function moveToTen(write: Parameters<typeof stubApi>[0]["write"]): Promise<void> {
  stubApi({ slots: slotsAnswer([NINE, TEN]), write });
  renderPage(<ManagePage token={MANAGE_TOKEN} view={bookingView} window={OPEN_WINDOW} />);
  await press("Reschedule");
  await pickTime(TUESDAY, "10:00");
  travelBeforeReactRenders();
  await press("Move to Tue 8 January, 10:00");
}

describe("an answer whose step back arrives before the page has rendered it", () => {
  it("still says the meeting was moved", async () => {
    await moveToTen(bookedAnswer(MOVED));
    expect(await screen.findByText("Your meeting has been moved.")).toBeVisible();
    await settle();
    expect(screen.getByText("Your meeting has been moved.")).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Pick a time" })).toBeNull();
  });

  it("still says the new time was taken when moving", async () => {
    await moveToTen(refusal("E_SCHED_004", 409));
    expect(await screen.findByText(TAKEN)).toBeVisible();
    await settle();
    expect(screen.getByText(TAKEN)).toBeVisible();
  });

  it("still says the time was taken when booking", async () => {
    stubApi({ slots: slotsAnswer([NINE, TEN]), write: refusal("E_SCHED_004", 409) });
    renderPage(<BookingPage token={TOKEN} view={linkView} window={OPEN_WINDOW} />);
    await pickTime(TUESDAY, "09:00");
    await fillForm();
    travelBeforeReactRenders();
    await press("Book Tue 8 January, 09:00");
    expect(await screen.findByText(TAKEN)).toBeVisible();
    await settle();
    expect(screen.getByText(TAKEN)).toBeVisible();
  });
});

describe("real presses of back", () => {
  function steps() {
    const onTravel = vi.fn<(step: string | null) => boolean>(() => true);
    const { result } = renderHook(() => useStepHistory(onTravel));
    return { onTravel, ...result.current };
  }

  it("reports a press right after a step was entered, before any render", async () => {
    const { enterStep, onTravel } = steps();
    act(() => enterStep("a"));
    await travel("back");
    expect(onTravel.mock.calls).toEqual([[null]]);
  });

  it("reports each press once, and not the step back it makes itself", async () => {
    const { enterStep, leaveStep, onTravel } = steps();
    enterStep("a");
    leaveStep();
    await settle();
    expect(onTravel).not.toHaveBeenCalled();

    enterStep("b");
    await travel("back");
    await travel("forward");
    await travel("back");
    expect(onTravel.mock.calls).toEqual([[null], ["b"], [null]]);
  });

  it("keeps a step entered while its own step back was still on the way", async () => {
    const { enterStep, leaveStep, onTravel } = steps();
    enterStep("a");
    leaveStep();
    enterStep("b");
    await settle();
    expect(onTravel).not.toHaveBeenCalled();
  });
});

describe("back while a request is pending", () => {
  it("shows the times, then the answer when it comes", async () => {
    let answer: (response: Response) => void = () => undefined;
    const pending = () => new Promise<Response>((resolve) => (answer = resolve));
    stubApi({ slots: slotsAnswer([NINE, TEN]), write: pending });
    renderPage(<ManagePage token={MANAGE_TOKEN} view={bookingView} window={OPEN_WINDOW} />);
    await press("Reschedule");
    await pickTime(TUESDAY, "10:00");
    await press("Move to Tue 8 January, 10:00");

    await travel("back");
    expect(await screen.findByRole("heading", { name: "Pick a time" })).toBeVisible();
    answer(Response.json({ ok: true, booking: MOVED }));

    expect(await screen.findByText("Your meeting has been moved.")).toBeVisible();
    await settle();
    expect(screen.getByText("Your meeting has been moved.")).toBeVisible();
    expect(window.location.pathname).toBe("/book/x");
  });
});
