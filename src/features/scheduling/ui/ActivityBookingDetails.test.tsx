// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const server = vi.hoisted(() => ({
  answer: {} as { data?: unknown; isError?: boolean },
  asked: vi.fn<(input: unknown, options: unknown) => void>(),
  invalidate: vi.fn(() => Promise.resolve()),
}));
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    useUtils: () => ({ scheduling: { bookingForActivity: { invalidate: server.invalidate } } }),
    scheduling: {
      bookingForActivity: {
        useQuery: (input: unknown, options: unknown) => {
          server.asked(input, options);
          return { data: undefined, isError: false, ...server.answer };
        },
      },
    },
  },
}));
vi.mock("../actions", () => ({
  resendInviteAction: () => Promise.resolve({ ok: true, value: { queued: true } }),
}));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));

import { ActivityBookingDetails } from "./ActivityBookingDetails";

const BOOKING = {
  inviteeName: "Jane Doe",
  inviteeEmail: "jane@example.com",
  hostName: "Nick Sawinyh",
  hostIsAssignee: true,
  invite: "not_sent",
  reason: null,
  revision: 1,
  canResend: true,
  isOver: false,
  answers: [] as { fieldId: string; label: string; value: string }[],
  videoUrl: null as string | null,
};

beforeEach(() => {
  server.answer = { data: BOOKING };
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const show = () => render(<ActivityBookingDetails activityId="a1" />);

it.each([
  ["sent", "Deleting this activity cancels the meeting and emails Jane Doe."],
  ["sending", "Deleting this activity cancels the meeting."],
  ["not_sent", "Deleting this activity cancels the meeting."],
])("says what deleting does while the invite is %s", (invite, sentence) => {
  server.answer = { data: { ...BOOKING, invite } };
  show();
  expect(screen.getByText(/Booked by/)).toBeInTheDocument();
  expect(screen.getByText(sentence)).toBeInTheDocument();
});

it.each([
  "sent",
  "sending",
  "not_sent",
])("says nothing about deleting a meeting that is over, invite %s", (invite) => {
  server.answer = { data: { ...BOOKING, invite, canResend: false, isOver: true } };
  show();
  expect(screen.getByText(/Booked by/)).toBeInTheDocument();
  expect(screen.queryByText(/Deleting this activity/)).not.toBeInTheDocument();
});

it("lists each question with its answer, as plain text", () => {
  const answers = [
    { fieldId: "topic", label: "What would you like to discuss?", value: "Renewal terms" },
    { fieldId: "size", label: "Team size", value: "<b>12</b>" },
  ];
  server.answer = { data: { ...BOOKING, answers } };
  show();
  expect(screen.getAllByRole("term").map((term) => term.textContent)).toEqual([
    "What would you like to discuss?",
    "Team size",
  ]);
  expect(screen.getAllByRole("definition").map((given) => given.textContent)).toEqual([
    "Renewal terms",
    "<b>12</b>",
  ]);
});

it("opens the video link in a new tab without passing anything on", () => {
  server.answer = { data: { ...BOOKING, videoUrl: "https://meet.google.com/abc" } };
  show();
  const link = screen.getByRole("link", { name: "Join video call" });
  expect(link).toHaveAttribute("href", "https://meet.google.com/abc");
  expect(link).toHaveAttribute("target", "_blank");
  expect(link).toHaveAttribute("rel", "noopener noreferrer");
});

it("shows neither a list nor a link when there is nothing to show", () => {
  show();
  expect(screen.queryByRole("term")).not.toBeInTheDocument();
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
});

it("reads the booking afresh each time it opens, and never on a timer", () => {
  show();
  expect(server.asked).toHaveBeenCalledWith({ activityId: "a1" }, { staleTime: 0 });
});

it("reads the booking again after the invite is sent again", async () => {
  show();
  await userEvent.click(screen.getByRole("button", { name: "Send again" }));
  expect(server.invalidate).toHaveBeenCalledExactlyOnceWith({ activityId: "a1" });
});

it.each([null, undefined])("shows nothing when the answer is %s", (data) => {
  server.answer = { data };
  const { container } = show();
  expect(container).toBeEmptyDOMElement();
});

it("says so when the booking could not be read", () => {
  server.answer = { isError: true };
  show();
  expect(screen.getByRole("status")).toHaveTextContent(
    "Could not check whether this meeting was booked through a link.",
  );
});
