// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingPage } from "./BookingPage";
import {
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
  slotsAnswer,
  stubApi,
  TEN,
  TOKEN,
} from "./publicPageTestKit";
import { reloadPage } from "./reloadPage";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/browserTimeZone", () => ({ browserTimeZone: () => "Europe/Berlin" }));
vi.mock("./reloadPage", () => ({ reloadPage: vi.fn() }));

beforeEach(() => {
  vi.spyOn(navigator, "language", "get").mockReturnValue("en-GB");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const TUESDAY = /January 8th/;
const SUBMIT = "Book Tue 8 January, 09:00";
const UNAVAILABLE = "This booking link isn't available right now.";
const FEBRUARY_TIME = "2030-02-05T08:00:00.000Z";
const unavailable = refusal("E_SCHED_003", 404);

function open(answers: Parameters<typeof stubApi>[0]) {
  const api = stubApi(answers);
  renderPage(<BookingPage token={TOKEN} view={linkView} window={OPEN_WINDOW} />);
  return api;
}

describe("BookingPage when times cannot be reloaded", () => {
  it("keeps the form when the time was taken and the reload fails too", async () => {
    const api = open({ slots: slotsAnswer([NINE, TEN]), write: refusal("E_SCHED_004", 409) });
    await pickTime(TUESDAY, "09:00");
    await fillForm();
    api.answers.slots = unavailable;
    await press(SUBMIT);
    expect(await screen.findByText(UNAVAILABLE)).toBeVisible();
    expect(screen.getByText("That time was just taken. Pick another one.")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Intro call" })).toBeVisible();
    api.answers.slots = slotsAnswer([NINE, TEN]);
    await press("Try again");
    await pickTime(TUESDAY, "10:00");
    expect(formValues()).toEqual(FILLED);
  });

  it("stays on the chosen month when that month fails after another one loaded", async () => {
    const api = open({ slots: slotsAnswer([NINE]) });
    await screen.findByRole("button", { name: TUESDAY });
    api.answers.slots = unavailable;
    await press(/next month/i);
    expect(await screen.findByText(UNAVAILABLE)).toBeVisible();
    expect(screen.getByText("February 2030")).toBeVisible();
    api.answers.slots = slotsAnswer([FEBRUARY_TIME]);
    await press("Try again");
    expect(await screen.findByRole("button", { name: /February 5th/ })).toBeEnabled();
    expect(screen.queryByText(UNAVAILABLE)).toBeNull();
    expect(screen.getByText("Pick a day to see its times.")).toHaveFocus();
  });

  it("shows the whole page as unavailable only when no times ever loaded, with a way back", async () => {
    open({ slots: unavailable });
    const heading = await screen.findByRole("heading", { name: UNAVAILABLE });
    expect(heading).toHaveFocus();
    await press("Try again");
    expect(reloadPage).toHaveBeenCalledTimes(1);
  });

  it("ignores a month's answer that arrives after the visitor moved on", async () => {
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const january = slotsAnswer([NINE]);
    open({
      slots: async (request) => {
        if (request.query.from !== "2029-12-31T23:00:00.000Z") {
          return slotsAnswer([FEBRUARY_TIME])(request);
        }
        await held;
        return january(request);
      },
    });
    await press(/next month/i);
    expect(await screen.findByRole("button", { name: /February 5th/ })).toBeEnabled();
    await act(async () => {
      release();
      await held;
    });
    expect(screen.getByText("February 2030")).toBeVisible();
    expect(screen.getByRole("button", { name: /February 5th/ })).toBeEnabled();
    expect(screen.queryByRole("button", { name: TUESDAY })).toBeNull();
  });
});

describe("BookingPage while sending", () => {
  it("moves focus to the message when the booking is refused as closed", async () => {
    open({ slots: slotsAnswer([NINE]), write: refusal("E_SCHED_005", 409) });
    await pickTime(TUESDAY, "09:00");
    await fillForm();
    await press(SUBMIT);
    const message = await screen.findByText("This link has already been used to book a meeting.");
    await waitFor(() => expect(message.closest("[role=status]")).toHaveFocus());
  });

  it("does not take focus for a link that was closed from the start", async () => {
    open({ slots: refusal("E_SCHED_005", 409) });
    await screen.findByText("This link has already been used to book a meeting.");
    expect(document.body).toHaveFocus();
  });

  it("uses one idempotency key for two submits in the same tick", async () => {
    const api = open({
      slots: slotsAnswer([NINE]),
      write: () => new Promise<Response>(() => undefined),
    });
    await pickTime(TUESDAY, "09:00");
    await fillForm();
    const form = screen.getByRole("button", { name: SUBMIT }).closest("form");
    act(() => {
      if (form === null) return;
      fireEvent.submit(form);
      fireEvent.submit(form);
    });
    await waitFor(() => expect(api.writes().length).toBeGreaterThan(0));
    const keys = new Set(api.writes().map((request) => request.body?.idempotencyKey));
    expect(keys.size).toBe(1);
  });
});
