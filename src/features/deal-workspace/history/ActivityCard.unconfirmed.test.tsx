// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import {
  ACTIVITY_COMPLETE_COPY,
  ACTIVITY_DELETE_COPY,
} from "@/features/activities/activityFailureCopy";
import type { CalendarActivity } from "@/features/activities/calendar";
import { ActivityCard } from "./ActivityCard";

const lost = vi.hoisted(() => vi.fn(() => Promise.reject(new TypeError("connection lost"))));
const reportError = vi.hoisted(() => vi.fn());

vi.mock("@/features/activities/actions", () => ({
  completeActivityAction: lost,
  deleteActivityAction: lost,
}));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    useUtils: () => ({
      activities: {
        listForEntity: { setData: vi.fn(), invalidate: vi.fn() },
        dayLoad: { invalidate: () => Promise.resolve() },
        listRows: { invalidate: () => Promise.resolve() },
      },
    }),
  },
}));
vi.mock("@/features/deal-workspace/DealActionErrorProvider", () => ({
  useDealActionError: () => reportError,
}));

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
});
beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  reportError.mockReset();
});

const AT = new Date("2026-07-02T10:00:00Z");
const ACTIVITY: CalendarActivity = {
  id: "a1",
  subject: "Discovery call",
  dueAt: AT,
  allDay: false,
  durationMinutes: null,
  typeKey: "call",
  done: false,
  dealId: "d1",
  personId: null,
  orgId: null,
  overdue: false,
  ownerName: "Nick",
};
const UNCONFIRMED = { id: ERROR_IDS.UI_ACTION_UNCONFIRMED };

it("reports a completion that never comes back and frees the checkbox, unticked", async () => {
  render(<ActivityCard activity={ACTIVITY} at={AT} />);

  await userEvent.click(screen.getByRole("checkbox", { name: "Mark as done" }));

  await waitFor(() =>
    expect(reportError).toHaveBeenCalledExactlyOnceWith(UNCONFIRMED, ACTIVITY_COMPLETE_COPY),
  );
  const checkbox = screen.getByRole("checkbox", { name: "Mark as done" });
  expect(checkbox).toBeEnabled();
  expect(checkbox).not.toBeChecked();
});

it("reports a delete that never comes back and frees the card", async () => {
  render(<ActivityCard activity={ACTIVITY} at={AT} />);
  await userEvent.click(screen.getByRole("button", { name: /more actions/i }));
  await userEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
  const confirm = await screen.findByRole("alertdialog");

  await userEvent.click(within(confirm).getByRole("button", { name: "Delete" }));

  await waitFor(() =>
    expect(reportError).toHaveBeenCalledExactlyOnceWith(UNCONFIRMED, ACTIVITY_DELETE_COPY),
  );
  await waitFor(() =>
    expect(screen.getByRole("checkbox", { name: "Mark as done", hidden: true })).toBeEnabled(),
  );
});
