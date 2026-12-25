// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import type { ActivityBooking } from "../bookingForActivity";

const { resendInviteAction } = vi.hoisted(() => ({ resendInviteAction: vi.fn() }));
vi.mock("../actions", () => ({ resendInviteAction }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));

import { BookedByLine } from "./BookedByLine";

const onSent = vi.fn();

beforeEach(() => {
  resendInviteAction.mockResolvedValue({ ok: true, value: { queued: true } });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const booking = (patch: Partial<ActivityBooking> = {}): ActivityBooking => ({
  inviteeName: "Jane Doe",
  inviteeEmail: "jane@example.com",
  hostName: "Nick Sawinyh",
  hostIsAssignee: true,
  invite: "sent",
  reason: null,
  revision: 1,
  canResend: true,
  isOver: false,
  ...patch,
});
const notSent = (patch: Partial<ActivityBooking> = {}) =>
  booking({ invite: "not_sent", reason: ERROR_IDS.SCHED_CALENDAR_DENIED, ...patch });

const line = (shown: ActivityBooking) => (
  <BookedByLine activityId="a1" booking={shown} onSent={onSent} />
);
const sendAgain = () => screen.queryByRole("button", { name: "Send again" });

describe("the booked by line", () => {
  it("names the invitee and their email", () => {
    const { container } = render(line(booking()));
    expect(container).toHaveTextContent("Booked by Jane Doe (jane@example.com)");
  });

  it.each([
    ["sending", "Calendar invite is being sent"],
    ["sent", "Calendar invite sent"],
  ] as const)("says the invite is %s and offers nothing to press", (invite, text) => {
    render(line(booking({ invite })));
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(sendAgain()).not.toBeInTheDocument();
  });

  it("says when the invite went out without a Meet link", () => {
    render(line(booking({ reason: ERROR_IDS.SCHED_MEET_REFUSED })));
    expect(
      screen.getByText(
        "Calendar invite sent without a Google Meet link, because Google did not create one.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("Calendar invite sent")).not.toBeInTheDocument();
    expect(sendAgain()).not.toBeInTheDocument();
  });

  it("gives the reason an invite was not sent, naming the host", () => {
    const { container } = render(line(notSent()));
    expect(container).toHaveTextContent(
      "Calendar invite not sent. Google refused access to Nick Sawinyh's calendar.",
    );
    expect(sendAgain()).toBeInTheDocument();
  });

  it("does not claim that the invite of a meeting already held was never sent", () => {
    const { container } = render(line(notSent({ isOver: true, canResend: false })));
    expect(container).toHaveTextContent(
      "Google Calendar was not updated. Google refused access to Nick Sawinyh's calendar.",
    );
    expect(container).not.toHaveTextContent("not sent");
  });

  it("shows the id of a reason it has no words for", () => {
    const { container } = render(line(notSent({ reason: ERROR_IDS.SCHED_EVENT_EXISTS })));
    expect(container).toHaveTextContent(ERROR_IDS.SCHED_EVENT_EXISTS);
  });

  it("names the host whose calendar holds the invite after a reassign", () => {
    render(line(booking({ hostIsAssignee: false })));
    expect(
      screen.getByText("The calendar invite stays on Nick Sawinyh's calendar."),
    ).toBeInTheDocument();
  });

  it("does not mention a calendar while the host is the assignee", () => {
    render(line(booking()));
    expect(screen.queryByText(/stays on/)).not.toBeInTheDocument();
  });
});

describe("Send again", () => {
  it("sends the activity's invite and shows it as sending", async () => {
    render(line(notSent()));

    await userEvent.click(screen.getByRole("button", { name: "Send again" }));

    expect(resendInviteAction).toHaveBeenCalledExactlyOnceWith({ activityId: "a1" }, "csrf");
    expect(screen.getByText("Calendar invite is being sent")).toBeInTheDocument();
    expect(sendAgain()).not.toBeInTheDocument();
    expect(onSent).toHaveBeenCalledOnce();
  });

  it("keeps showing sending while the old answer is read again", async () => {
    const { rerender } = render(line(notSent()));
    await userEvent.click(screen.getByRole("button", { name: "Send again" }));

    rerender(line(notSent()));

    expect(screen.getByText("Calendar invite is being sent")).toBeInTheDocument();
  });

  it("offers the button again when the new attempt failed for the same reason", async () => {
    const { rerender } = render(line(notSent({ revision: 1 })));
    await userEvent.click(screen.getByRole("button", { name: "Send again" }));

    rerender(line(notSent({ revision: 2 })));

    expect(sendAgain()).toBeInTheDocument();
  });

  it("is not offered to someone who cannot use it, who still sees the reason", () => {
    const { container } = render(line(notSent({ canResend: false })));

    expect(sendAgain()).not.toBeInTheDocument();
    expect(container).toHaveTextContent("Calendar invite not sent. Google refused access");
  });

  it.each([
    [
      ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED,
      "Nick Sawinyh's Google Calendar is not connected. The invite goes out once it is connected on the Meeting scheduler page.",
    ],
    [ERROR_IDS.SCHED_BOOKING_STARTED, "This meeting has already started"],
    [ERROR_IDS.SCHED_BOOKING_NOT_FOUND, "This meeting was cancelled"],
    [ERROR_IDS.PERM_DENIED, "permission"],
  ])("says in words why it was refused with %s, and stays pressable", async (id, text) => {
    resendInviteAction.mockResolvedValue({ ok: false, error: { id } });
    render(line(notSent()));

    await userEvent.click(screen.getByRole("button", { name: "Send again" }));

    expect(screen.getByRole("alert")).toHaveTextContent(text);
    expect(sendAgain()).toBeEnabled();
    expect(onSent).not.toHaveBeenCalled();
  });

  it("says so when the request never came back", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    resendInviteAction.mockRejectedValue(new TypeError("offline"));
    render(line(notSent()));

    await userEvent.click(screen.getByRole("button", { name: "Send again" }));

    expect(screen.getByRole("alert")).toHaveTextContent("We could not confirm");
    expect(sendAgain()).toBeEnabled();
  });
});
