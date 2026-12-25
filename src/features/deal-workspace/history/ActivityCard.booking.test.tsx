// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import type { CalendarActivity } from "@/features/activities/calendar";
import type { ActivityBooking } from "@/features/scheduling/bookingForActivity";
import { ActivityCard } from "./ActivityCard";

vi.mock("@/features/activities/actions", () => ({
  completeActivityAction: vi.fn(),
  deleteActivityAction: vi.fn(),
}));
vi.mock("@/features/scheduling/actions", () => ({
  resendInviteAction: () => Promise.resolve({ ok: true, value: { queued: true } }),
}));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    useUtils: () => ({ activities: { listForEntity: { setData: vi.fn(), invalidate: vi.fn() } } }),
  },
}));
vi.mock("@/features/deal-workspace/DealActionErrorProvider", () => ({
  useDealActionError: () => vi.fn(),
}));

afterEach(cleanup);

const AT = new Date("2026-07-02T10:00:00Z");
const BOOKING: ActivityBooking = {
  inviteeName: "Jane Doe",
  inviteeEmail: "jane@example.com",
  hostName: "Nick Sawinyh",
  hostIsAssignee: true,
  invite: "not_sent",
  reason: null,
  revision: 1,
  canResend: true,
  isOver: false,
};
const activity = (booking?: ActivityBooking | null): CalendarActivity => ({
  id: "a1",
  subject: "Intro call",
  dueAt: AT,
  allDay: false,
  durationMinutes: 30,
  typeKey: "meeting",
  done: false,
  dealId: "d1",
  personId: null,
  orgId: null,
  overdue: false,
  ownerName: "Nick",
  booking,
});

it("shows who booked from the history itself, and reloads the history after Send again", async () => {
  const onChanged = vi.fn();
  const { container } = render(
    <ActivityCard activity={activity(BOOKING)} at={AT} onChanged={onChanged} />,
  );
  expect(container).toHaveTextContent("Booked by Jane Doe (jane@example.com)");

  await userEvent.click(screen.getByRole("button", { name: "Send again" }));

  expect(screen.getByText("Calendar invite is being sent")).toBeInTheDocument();
  expect(onChanged).toHaveBeenCalledOnce();
});

it.each([
  [
    "sent",
    { ...BOOKING, invite: "sent" as const },
    "Deleting this activity cancels the meeting and emails Jane Doe. This cannot be undone.",
  ],
  [
    "being sent",
    { ...BOOKING, invite: "sending" as const },
    "Deleting this activity cancels the meeting. This cannot be undone.",
  ],
  ["not sent", BOOKING, "Deleting this activity cancels the meeting. This cannot be undone."],
  ["over", { ...BOOKING, invite: "sent" as const, isOver: true }, "This cannot be undone."],
  ["not booked", null, "This cannot be undone."],
])("asks before deleting a meeting that is %s", async (_state, booking, question) => {
  render(<ActivityCard activity={activity(booking)} at={AT} />);

  await userEvent.click(screen.getByRole("button", { name: "More actions" }));
  await userEvent.click(screen.getByRole("menuitem", { name: "Delete" }));

  expect(await screen.findByRole("alertdialog")).toHaveAccessibleDescription(question);
});

it.each([null, undefined])("shows no booking line when the booking is %s", (booking) => {
  render(<ActivityCard activity={activity(booking)} at={AT} />);
  expect(screen.queryByText(/Booked by/)).not.toBeInTheDocument();
});
