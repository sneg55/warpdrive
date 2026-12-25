// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

const lost = vi.hoisted(() => vi.fn(() => Promise.reject(new TypeError("connection lost"))));

vi.mock("./actions", () => ({
  editActivityAction: lost,
  deleteActivityAction: lost,
  completeActivityAction: lost,
}));
vi.mock("@/features/scheduling/actions", () => ({ resendInviteAction: vi.fn() }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    activities: {
      listTypes: { useQuery: () => ({ data: [{ id: "t1", key: "call", name: "Call" }] }) },
      dayLoad: { useQuery: () => ({ data: undefined }) },
    },
    scheduling: { bookingForActivity: { useQuery: () => ({ data: null, isError: false }) } },
    useUtils: () => ({
      activities: {
        dayLoad: { invalidate: () => Promise.resolve() },
        listRows: { invalidate: () => Promise.resolve() },
      },
    }),
  },
}));

import { ActivityEditModal } from "./ActivityEditModal";

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
});
beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(cleanup);

const activity = {
  id: "a1",
  subject: "Discovery",
  typeId: "t1",
  priority: null,
  dueAtIso: null,
  allDay: false,
  durationMinutes: 30,
  location: null,
  done: false,
};

it.each([
  ["Save", "We could not confirm the activity was saved. Check it before saving again."],
  [
    "Delete",
    "We could not confirm whether the activity was deleted. It may or may not be gone, so check before trying again.",
  ],
  [
    "Mark as done",
    "We could not confirm the activity was updated. Check whether it is done before trying again.",
  ],
])("says so and can be used again when %s never comes back", async (button, message) => {
  const onClose = vi.fn();
  render(<ActivityEditModal activity={activity} onClose={onClose} />);
  await userEvent.type(screen.getByLabelText("Subject"), "!");

  await userEvent.click(screen.getByRole("button", { name: button }));

  expect(screen.getByRole("alert")).toHaveTextContent(message);
  expect(screen.getByRole("button", { name: button })).toBeEnabled();
  expect(onClose).not.toHaveBeenCalled();
});

it("keeps the message outside the part that scrolls, so it is never out of sight", async () => {
  render(<ActivityEditModal activity={activity} onClose={vi.fn()} />);

  await userEvent.click(screen.getByRole("button", { name: "Delete" }));

  const scroller = screen.getByLabelText("Subject").closest(".overflow-y-auto");
  expect(scroller).not.toBeNull();
  expect(scroller).not.toContainElement(screen.getByRole("alert"));
});
