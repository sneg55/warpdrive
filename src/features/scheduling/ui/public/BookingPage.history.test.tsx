// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingPage } from "./BookingPage";
import {
  bookedAnswer,
  FILLED,
  fillForm,
  formValues,
  linkView,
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

const TUESDAY = /January 8th/;
const SUBMIT = "Book Tue 8 January, 09:00";
const TIMES = { name: "Pick a time" };

function open(write?: Parameters<typeof stubApi>[0]["write"]) {
  const api = stubApi({ slots: slotsAnswer([NINE, TEN]), write });
  renderPage(<BookingPage token={TOKEN} view={linkView} window={OPEN_WINDOW} />);
  return api;
}

describe("BookingPage and the browser's back button", () => {
  it("goes back to the times and forward to the form, keeping what was typed", async () => {
    open();
    await pickTime(TUESDAY, "09:00");
    await fillForm();
    await travel("back");
    expect(await screen.findByRole("heading", TIMES)).toHaveFocus();
    expect(screen.getByRole("button", { name: "09:00" })).toBeVisible();
    await travel("forward");
    expect(await screen.findByRole("button", { name: SUBMIT })).toBeVisible();
    expect(formValues()).toEqual(FILLED);
    expect(window.location.pathname).toBe("/book/x");
  });

  it("lets the focused heading decide the scroll position, not the browser", () => {
    window.history.scrollRestoration = "auto";
    open();
    expect(window.history.scrollRestoration).toBe("manual");
  });

  it("treats Change time as a step back, so forward returns to the form", async () => {
    open();
    const before = window.history.length;
    await pickTime(TUESDAY, "09:00");
    await fillForm();
    await press("Change time");
    await screen.findByRole("heading", TIMES);
    await settle();
    await travel("forward");
    expect(await screen.findByRole("button", { name: SUBMIT })).toBeVisible();
    expect(formValues()).toEqual(FILLED);
    expect(window.history.length).toBe(before + 1);
  });

  it("never brings the form back after booking", async () => {
    open(bookedAnswer());
    await pickTime(TUESDAY, "09:00");
    await fillForm();
    await press(SUBMIT);
    const heading = await screen.findByRole("heading", { name: "You're booked." });
    await settle();
    await travel("forward");
    expect(heading).toBeVisible();
    await travel("back");
    expect(heading).toBeVisible();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("leaves the page with one press of back after booking", async () => {
    window.history.replaceState(null, "", "/before");
    window.history.pushState(null, "", "/book/x");
    open(bookedAnswer());
    await pickTime(TUESDAY, "09:00");
    await fillForm();
    await press(SUBMIT);
    await screen.findByRole("heading", { name: "You're booked." });
    await settle();
    await travel("back");
    expect(window.location.pathname).toBe("/before");
  });

  it("leaves the page with one press of back after a reload on the form", async () => {
    window.history.replaceState(null, "", "/before");
    window.history.pushState(null, "", "/book/x");
    window.history.pushState({ publicBookingStep: NINE }, "");
    open();
    await settle();
    expect(await screen.findByRole("heading", TIMES)).toBeVisible();
    await travel("back");
    expect(window.location.pathname).toBe("/before");
  });

  it("does not go forward to a time that was just taken", async () => {
    open(refusal("E_SCHED_004", 409));
    await pickTime(TUESDAY, "09:00");
    await fillForm();
    await press(SUBMIT);
    expect(await screen.findByText("That time was just taken. Pick another one.")).toBeVisible();
    await settle();
    expect(screen.getByText("That time was just taken. Pick another one.")).toBeVisible();
    await travel("forward");
    expect(screen.queryByRole("textbox")).toBeNull();
    await press("10:00");
    await waitFor(() => expect(formValues()).toEqual(FILLED));
  });
});
