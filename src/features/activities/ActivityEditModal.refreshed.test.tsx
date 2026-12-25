// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const { editActivityAction } = vi.hoisted(() => ({
  editActivityAction: vi.fn(() => Promise.resolve({ ok: true })),
}));
vi.mock("./actions", () => ({
  editActivityAction,
  deleteActivityAction: vi.fn(),
  completeActivityAction: vi.fn(),
}));
vi.mock("@/features/scheduling/actions", () => ({ resendInviteAction: vi.fn() }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("@/lib/trpc-client", () => {
  const invalidate = () => Promise.resolve();
  return {
    trpc: {
      activities: {
        listTypes: { useQuery: () => ({ data: [] }) },
        dayLoad: { useQuery: () => ({ data: undefined }) },
      },
      scheduling: { bookingForActivity: { useQuery: () => ({ data: null, isError: false }) } },
      useUtils: () => ({ activities: { dayLoad: { invalidate }, listRows: { invalidate } } }),
    },
  };
});

import { ActivityEditModal } from "./ActivityEditModal";

afterEach(cleanup);

const TEN = {
  id: "a1",
  subject: "Intro call",
  typeId: "t1",
  priority: null,
  dueAtIso: "2026-07-15T10:00:00.000Z",
  allDay: false,
  durationMinutes: 30,
  location: null,
  done: false,
};

it("does not move a meeting back when the page behind it was refreshed meanwhile", async () => {
  const { rerender } = render(<ActivityEditModal activity={TEN} onClose={vi.fn()} />);
  const moved = { ...TEN, dueAtIso: "2026-07-15T14:00:00.000Z" };
  rerender(<ActivityEditModal activity={moved} onClose={vi.fn()} />);

  fireEvent.change(screen.getByLabelText("Location"), { target: { value: "Room 4" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  await waitFor(() =>
    expect(editActivityAction).toHaveBeenCalledWith({ id: "a1", location: "Room 4" }, "csrf"),
  );
});
