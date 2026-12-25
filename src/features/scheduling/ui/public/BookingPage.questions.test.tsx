// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { makeQueryClient } from "@/lib/queryClient";
import { BookingPage } from "./BookingPage";
import {
  bookedAnswer,
  fillForm,
  formValues,
  linkView,
  NINE,
  OPEN_WINDOW,
  pickTime,
  press,
  refusal,
  slotsAnswer,
  stubApi,
  TEN,
  TOKEN,
} from "./publicPageTestKit";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/browserTimeZone", () => ({ browserTimeZone: () => "Europe/Berlin" }));

beforeEach(() => {
  vi.spyOn(navigator, "language", "get").mockReturnValue("en-GB");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const SUBMIT = "Book Tue 8 January, 09:00";
const CHANGED = "The questions have changed. Please check your answers.";
const EDITED = {
  ...linkView,
  inviteeFields: [
    { id: "size", label: "Company size", required: true },
    { id: "budget", label: "Budget", required: true },
  ],
};
const client = makeQueryClient();
const page = (view: typeof linkView) => (
  <QueryClientProvider client={client}>
    <BookingPage token={TOKEN} view={view} window={OPEN_WINDOW} />
  </QueryClientProvider>
);

it("shows the new questions, keeps what still fits, and can then book", async () => {
  const api = stubApi({ slots: slotsAnswer([NINE, TEN]), write: refusal("E_SCHED_019", 409) });
  const { rerender } = render(page(linkView));
  await pickTime(/January 8th/, "09:00");
  await fillForm();
  await userEvent.type(screen.getByLabelText(/^Topic/), "Pricing");

  await press(SUBMIT);
  await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  rerender(page(EDITED));

  expect(screen.getByText(CHANGED)).toBeVisible();
  expect(screen.getByLabelText(/^Budget/)).toBeRequired();
  expect(screen.queryByLabelText(/^Topic/)).toBeNull();
  expect(formValues()).toEqual(["Jane Doe", "jane@example.com", "50", ""]);

  api.answers.write = bookedAnswer();
  await userEvent.type(screen.getByLabelText(/^Budget/), "10k");
  await press(SUBMIT);

  expect(await screen.findByRole("heading", { name: "You're booked." })).toBeVisible();
  expect(api.writes().at(-1)?.body).toMatchObject({
    start: NINE,
    answers: [
      { fieldId: "size", value: "50" },
      { fieldId: "budget", value: "10k" },
    ],
  });
});
