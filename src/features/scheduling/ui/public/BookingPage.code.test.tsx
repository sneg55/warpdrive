// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingPage } from "./BookingPage";
import {
  bookedAnswer,
  doneAnswer,
  fillForm,
  linkView,
  NINE,
  OPEN_WINDOW,
  pickTime,
  press,
  refusal,
  renderPage,
  type SentRequest,
  slotsAnswer,
  stubApi,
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
  refresh.mockReset();
});

type Write = NonNullable<Parameters<typeof stubApi>[0]["write"]>;
const SEND = "Email me a code";
const SUBMIT = "Book Tue 8 January, 09:00";
const isCodeRequest = ({ path }: SentRequest) => path.endsWith("/code");
const codeBox = () => screen.findByLabelText(/^Code/);

function answering(answers: { code?: Write; book?: Write }): Write {
  const { code = doneAnswer, book = bookedAnswer() } = answers;
  return (request) => (isCodeRequest(request) ? code(request) : book(request));
}

function open(write: Write = answering({}), requiresEmailCode = true) {
  const api = stubApi({ slots: slotsAnswer([NINE]), write });
  const view = { ...linkView, requiresEmailCode };
  renderPage(<BookingPage token={TOKEN} view={view} window={OPEN_WINDOW} />);
  return { ...api, sentCodes: () => api.writes().filter(isCodeRequest) };
}

async function askForCode(): Promise<void> {
  await pickTime(/January 8th/, "09:00");
  await fillForm();
  await press(SEND);
}

describe("booking on a link that asks for an email code", () => {
  it("emails a code first and books with it", async () => {
    const api = open();
    await askForCode();
    const box = await codeBox();
    expect(api.writes().map(({ path, body }) => [path, body])).toEqual([
      [`/api/booking/${TOKEN}/code`, { email: "jane@example.com" }],
    ]);
    expect(screen.getByText("We sent a 6-digit code to jane@example.com.")).toBeVisible();
    await waitFor(() => expect(box).toHaveFocus());
    expect(box).toHaveAttribute("autocomplete", "one-time-code");

    await userEvent.type(box, " 042042 ");
    await press(SUBMIT);
    expect(await screen.findByRole("heading", { name: "You're booked." })).toBeVisible();
    expect(api.writes()[1]).toMatchObject({
      path: `/api/booking/${TOKEN}`,
      body: { email: "jane@example.com", code: "042042" },
    });
  });

  it("checks the details before it emails anything", async () => {
    const api = open();
    await pickTime(/January 8th/, "09:00");
    await press(SEND);
    expect(await screen.findByText("Enter your email address.")).toBeVisible();
    expect(api.writes()).toEqual([]);
  });

  it("wants all 6 digits before it books", async () => {
    const api = open();
    await askForCode();
    await userEvent.type(await codeBox(), "123");
    await press(SUBMIT);
    expect(await screen.findByText("Enter the 6-digit code.")).toBeVisible();
    expect(api.writes()).toHaveLength(1);
  });

  it("keeps the form after a wrong code and can send a new one", async () => {
    const api = open(answering({ book: refusal("E_SCHED_022", 409) }));
    await askForCode();
    await userEvent.type(await codeBox(), "111111");
    await press(SUBMIT);
    expect(
      await screen.findByText("That code is wrong or has expired. Try again or get a new one."),
    ).toBeVisible();
    await press("Send a new code");
    await waitFor(() => expect(api.sentCodes()).toHaveLength(2));
    expect(await codeBox()).toHaveValue("");
    expect(screen.getByLabelText(/^Name/)).toHaveValue("Jane Doe");
  });

  it("asks for another code when the address is changed", async () => {
    const api = open();
    await askForCode();
    await userEvent.type(await codeBox(), "123456");
    await userEvent.type(screen.getByLabelText(/^Email/), ".au");
    expect(screen.queryByLabelText(/^Code/)).toBeNull();
    await press(SEND);
    expect(await codeBox()).toHaveValue("");
    expect(api.sentCodes().at(-1)?.body).toEqual({ email: "jane@example.com.au" });
  });

  it.each([
    ["E_SCHED_024", 424, "The code could not be sent. Try again."],
    ["E_SCHED_018", 429, "Too many attempts from your network. Try again later."],
  ])("explains %s when no code could be sent", async (id, status, copy) => {
    open(answering({ code: refusal(id, status) }));
    await askForCode();
    expect(await screen.findByText(copy)).toBeVisible();
    expect(screen.queryByLabelText(/^Code/)).toBeNull();
  });
});

describe("the code box", () => {
  it("opens for a code sent earlier when no more can be sent", async () => {
    const api = open(answering({ code: refusal("E_SCHED_023", 429) }));
    await askForCode();
    expect(
      await screen.findByText(
        "Too many codes were sent to this address. Use the newest one, or try again in an hour.",
      ),
    ).toBeVisible();
    await userEvent.type(await codeBox(), "123456");
    await press(SUBMIT);
    expect(await screen.findByRole("heading", { name: "You're booked." })).toBeVisible();
    expect(api.writes().at(-1)?.body).toMatchObject({ code: "123456" });
  });

  it("leaves the focus in the address while it is being corrected", async () => {
    open();
    await askForCode();
    await codeBox();
    const email = screen.getByLabelText(/^Email/);
    await userEvent.clear(email);
    await userEvent.type(email, "jane@example.com.au");
    expect(email).toHaveValue("jane@example.com.au");
    expect(email).toHaveFocus();
  });

  it("holds every button while a new code is on its way", async () => {
    const code = vi.fn<Write>(doneAnswer);
    const api = open(answering({ code }));
    await askForCode();
    await codeBox();
    code.mockImplementation(() => new Promise<Response>(() => undefined));
    await press("Send a new code");
    await waitFor(() => expect(screen.getByRole("button", { name: SUBMIT })).toBeDisabled());
    expect(screen.getByRole("button", { name: "Send a new code" })).toBeDisabled();
    expect(api.sentCodes()).toHaveLength(2);
  });
});

describe("a link whose code setting changed while the page was open", () => {
  it("emails a code when booking says one is needed", async () => {
    const book = vi.fn<Write>(refusal("E_SCHED_021", 409));
    const api = open(answering({ book }), false);
    await pickTime(/January 8th/, "09:00");
    await fillForm();
    await press(SUBMIT);
    await userEvent.type(await codeBox(), "123456");
    expect(api.sentCodes()).toHaveLength(1);
    book.mockImplementation(bookedAnswer());
    await press(SUBMIT);
    expect(await screen.findByRole("heading", { name: "You're booked." })).toBeVisible();
  });

  it("reloads the form when a code is no longer needed", async () => {
    open(answering({ code: refusal("E_SCHED_019", 409) }));
    await askForCode();
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  });

  it("books without a code once the setting is off again", async () => {
    const book = vi.fn<Write>(refusal("E_SCHED_021", 409));
    open(answering({ book, code: refusal("E_SCHED_019", 409) }), false);
    await pickTime(/January 8th/, "09:00");
    await fillForm();
    await press(SUBMIT);
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    book.mockImplementation(bookedAnswer());
    await press(SUBMIT);
    expect(await screen.findByRole("heading", { name: "You're booked." })).toBeVisible();
  });
});
