// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeQueryClient } from "@/lib/queryClient";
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
  settle,
  slotsAnswer,
  stubApi,
  TEN,
  TOKEN,
  travel,
} from "./publicPageTestKit";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/browserTimeZone", () => ({ browserTimeZone: () => "Europe/Berlin" }));

beforeEach(() => {
  vi.spyOn(navigator, "language", "get").mockReturnValue("en-GB");
  window.history.pushState(null, "", "/before");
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
const TAKEN = "That time was just taken. Pick another one.";
const CHANGED = "The questions have changed. Please check your answers.";

function Page() {
  const [client] = useState(makeQueryClient);
  const [view, setView] = useState(linkView);
  router.refresh.mockImplementation(() => {
    window.history.replaceState({ __NA: true }, "");
    setView({ ...linkView, inviteeFields: [] });
  });
  return (
    <QueryClientProvider client={client}>
      <BookingPage token={TOKEN} view={view} window={OPEN_WINDOW} />
    </QueryClientProvider>
  );
}

function openBooking(write: Parameters<typeof stubApi>[0]["write"]) {
  const api = stubApi({ slots: slotsAnswer([NINE, TEN]), write });
  render(<Page />);
  return api;
}

async function submitForm(): Promise<void> {
  await pickTime(TUESDAY, "09:00");
  await fillForm();
  await press(SUBMIT);
}

async function goForwardInVain(): Promise<void> {
  await settle();
  await travel("forward");
  await settle();
}

describe("one press of back after a forward that was refused", () => {
  it("leaves the booking page when the time had been taken", async () => {
    openBooking(refusal("E_SCHED_004", 409));
    await submitForm();
    expect(await screen.findByText(TAKEN)).toBeVisible();
    await goForwardInVain();
    expect(screen.getByText(TAKEN)).toBeVisible();

    await travel("back");
    expect(window.location.pathname).toBe("/before");
  });

  it("leaves the booking page after a booking", async () => {
    openBooking(bookedAnswer());
    await submitForm();
    await screen.findByRole("heading", { name: "You're booked." });
    await goForwardInVain();

    await travel("back");
    expect(window.location.pathname).toBe("/before");
  });

  it("leaves the manage page after the meeting moved", async () => {
    const moved = { ...bookingView, startsAt: TEN, endsAt: "2030-01-08T09:30:00.000Z" };
    stubApi({ slots: slotsAnswer([NINE, TEN]), write: bookedAnswer(moved) });
    render(
      <QueryClientProvider client={makeQueryClient()}>
        <ManagePage token={MANAGE_TOKEN} view={bookingView} window={OPEN_WINDOW} />
      </QueryClientProvider>,
    );
    await press("Reschedule");
    await pickTime(TUESDAY, "10:00");
    await press("Move to Tue 8 January, 10:00");
    await screen.findByText("Your meeting has been moved.");
    await goForwardInVain();

    await travel("back");
    expect(window.location.pathname).toBe("/before");
  });
});

describe("one press of back after the questions changed", () => {
  async function questionsChanged() {
    const api = openBooking(refusal("E_SCHED_019", 409));
    await submitForm();
    expect(await screen.findByText(CHANGED)).toBeVisible();
    await waitFor(() => expect(screen.queryByLabelText(/^Company size/)).toBeNull());
    return api;
  }

  it("shows the times", async () => {
    await questionsChanged();
    await travel("back");
    expect(await screen.findByRole("heading", { name: "Pick a time" })).toBeVisible();
    expect(window.location.pathname).toBe("/book/x");
  });

  it("leaves the page once Change time was pressed", async () => {
    await questionsChanged();
    await press("Change time");
    await screen.findByRole("heading", { name: "Pick a time" });
    await settle();

    await travel("back");
    expect(window.location.pathname).toBe("/before");
  });

  it("leaves the page once the meeting was booked after all", async () => {
    const api = await questionsChanged();
    api.answers.write = bookedAnswer();
    await press(SUBMIT);
    await screen.findByRole("heading", { name: "You're booked." });
    await settle();

    await travel("back");
    expect(window.location.pathname).toBe("/before");
  });

  it("still leads forward to the form after going back", async () => {
    await questionsChanged();
    await travel("back");
    await screen.findByRole("heading", { name: "Pick a time" });
    await travel("forward");
    expect(await screen.findByRole("button", { name: SUBMIT })).toBeVisible();
  });
});
