// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingPage } from "./BookingPage";
import {
  bookedAnswer,
  linkView,
  NINE,
  networkDown,
  OPEN_WINDOW,
  pickTime,
  refusal,
  renderPage,
  slotsAnswer,
  stubApi,
  TEN,
  TOKEN,
} from "./publicPageTestKit";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/browserTimeZone", () => ({ browserTimeZone: () => "Europe/Berlin" }));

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

function open(answers: Parameters<typeof stubApi>[0] = { slots: slotsAnswer([NINE, TEN]) }) {
  const api = stubApi(answers);
  renderPage(<BookingPage token={TOKEN} view={linkView} window={OPEN_WINDOW} />);
  return api;
}

async function fillAndSubmit(): Promise<void> {
  await pickTime(TUESDAY, "09:00");
  await userEvent.type(screen.getByLabelText(/^Name/), "Jane Doe");
  await userEvent.type(screen.getByLabelText(/^Email/), "jane@example.com");
  await userEvent.type(screen.getByLabelText(/^Company size/), "50");
  await userEvent.click(screen.getByRole("button", { name: SUBMIT }));
}

describe("BookingPage", () => {
  it("books the chosen time and shows the confirmation with focus on its heading", async () => {
    const api = open({ slots: slotsAnswer([NINE, TEN]), write: bookedAnswer() });
    await fillAndSubmit();
    const heading = await screen.findByRole("heading", { name: "You're booked." });
    expect(heading).toHaveFocus();
    expect(api.writes()).toHaveLength(1);
    expect(api.writes()[0]).toMatchObject({
      path: `/api/booking/${TOKEN}`,
      body: {
        start: NINE,
        name: "Jane Doe",
        email: "jane@example.com",
        timeZone: "Europe/Berlin",
        answers: [
          { fieldId: "size", value: "50" },
          { fieldId: "topic", value: "" },
        ],
      },
    });
  });

  it.each([
    ["a network failure", networkDown],
    ["a server error", refusal("E_SCHED_003", 500)],
  ])("keeps everything typed and reuses the idempotency key after %s", async (_name, write) => {
    const api = open({ slots: slotsAnswer([NINE, TEN]), write });
    await fillAndSubmit();
    expect(await screen.findByText("Something went wrong. Try again.")).toBeVisible();
    expect(screen.getByLabelText(/^Name/)).toHaveValue("Jane Doe");
    expect(screen.getByLabelText(/^Company size/)).toHaveValue("50");
    api.answers.write = bookedAnswer();
    await userEvent.click(screen.getByRole("button", { name: SUBMIT }));
    await screen.findByRole("heading", { name: "You're booked." });
    const [first, second] = api.writes().map((request) => request.body?.idempotencyKey);
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(second).toBe(first);
  });

  it("takes the last failure away while a retry is being sent", async () => {
    const api = open({ slots: slotsAnswer([NINE]), write: networkDown });
    await fillAndSubmit();
    await screen.findByText("Something went wrong. Try again.");
    api.answers.write = () => new Promise<Response>(() => undefined);
    await userEvent.click(screen.getByRole("button", { name: SUBMIT }));
    expect(await screen.findByRole("button", { name: "Booking" })).toBeDisabled();
    expect(screen.queryByText("Something went wrong. Try again.")).toBeNull();
  });

  it("makes a new idempotency key once the form is edited or another time is picked", async () => {
    const api = open({ slots: slotsAnswer([NINE, TEN]), write: networkDown });
    await fillAndSubmit();
    await screen.findByText("Something went wrong. Try again.");
    await userEvent.type(screen.getByLabelText(/^Name/), "!");
    await userEvent.click(screen.getByRole("button", { name: SUBMIT }));
    await waitFor(() => expect(api.writes()).toHaveLength(2));
    await userEvent.click(await screen.findByRole("button", { name: "Change time" }));
    await userEvent.click(await screen.findByRole("button", { name: "10:00" }));
    await userEvent.click(screen.getByRole("button", { name: "Book Tue 8 January, 10:00" }));
    await waitFor(() => expect(api.writes()).toHaveLength(3));
    const keys = api.writes().map((request) => request.body?.idempotencyKey);
    expect(new Set(keys).size).toBe(3);
  });

  it("keeps the form, says the time was taken and reloads the times", async () => {
    const api = open({
      slots: slotsAnswer([NINE, TEN]),
      write: refusal("E_SCHED_004", 409),
    });
    await fillAndSubmit();
    expect(await screen.findByText("That time was just taken. Pick another one.")).toBeVisible();
    await waitFor(() => expect(api.reads()).toHaveLength(2));
    expect(screen.queryByRole("button", { name: "09:00" })).toBeNull();
    await userEvent.click(await screen.findByRole("button", { name: "10:00" }));
    expect(screen.queryByText("That time was just taken. Pick another one.")).toBeNull();
    expect(screen.getByLabelText(/^Name/)).toHaveValue("Jane Doe");
    expect(screen.getByLabelText(/^Email/)).toHaveValue("jane@example.com");
    expect(screen.getByLabelText(/^Company size/)).toHaveValue("50");
  });

  it.each([
    ["E_SCHED_001", 400, "Check the details and try again."],
    ["E_SCHED_003", 404, "This booking link isn't available right now."],
    [
      "E_SCHED_006",
      429,
      "You've already booked 3 upcoming meetings with Nick Sawinyh, counting any you cancelled. You can book again once one of those times has passed.",
    ],
    ["E_SCHED_018", 429, "Too many attempts from your network. Try again later."],
    ["E_API_999", 400, "Something went wrong. Try again."],
  ])("answers a refusal %s beside the form, which keeps its values", async (id, status, copy) => {
    open({ slots: slotsAnswer([NINE]), write: refusal(id, status) });
    await fillAndSubmit();
    expect(await screen.findByText(copy)).toBeVisible();
    expect(screen.getByLabelText(/^Name/)).toHaveValue("Jane Doe");
  });

  it.each([
    ["loading the times", { slots: refusal("E_SCHED_005", 409) }, () => Promise.resolve()],
    ["booking", { slots: slotsAnswer([NINE]), write: refusal("E_SCHED_005", 409) }, fillAndSubmit],
  ])("says a used link is closed when %s", async (_name, answers, act) => {
    open(answers);
    await act();
    expect(
      await screen.findByText("This link has already been used to book a meeting."),
    ).toBeVisible();
    expect(screen.queryByRole("grid")).toBeNull();
  });

  it("shows the unavailable state when the calendar cannot be read", async () => {
    document.title = "Intro call with Nick Sawinyh";
    const api = open({ slots: refusal("E_SCHED_003", 404) });
    expect(
      await screen.findByRole("heading", { name: "This booking link isn't available right now." }),
    ).toBeVisible();
    expect(screen.queryByText("Intro call")).toBeNull();
    expect(document.title).toBe("Book a meeting");
    expect(api.reads()).toHaveLength(1);
  });

  it("shows the link's text as text, with the description's line breaks", async () => {
    stubApi({ slots: slotsAnswer([NINE]) });
    const view = { ...linkView, description: "<b>One</b>\nTwo", footer: "<i>Bye</i>" };
    renderPage(<BookingPage token={TOKEN} view={view} window={OPEN_WINDOW} />);
    const description = await screen.findByText(/<b>One<\/b>/);
    expect(description.textContent).toBe("<b>One</b>\nTwo");
    expect(description).toHaveClass("whitespace-pre-line");
    expect(screen.getByText("<i>Bye</i>")).toBeVisible();
    expect(screen.getByText("Google Meet")).toBeVisible();
    expect(screen.getByText("30 min")).toBeVisible();
  });
});
