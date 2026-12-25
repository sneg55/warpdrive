// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ViewerTimeZoneProvider } from "@/lib/useViewerZone";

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

const { editActivityAction } = vi.hoisted(() => ({
  editActivityAction: vi.fn(() => Promise.resolve({ ok: true as const, value: { id: "a1" } })),
}));
vi.mock("./actions", () => ({
  editActivityAction,
  deleteActivityAction: vi.fn(),
  completeActivityAction: vi.fn(),
}));
vi.mock("@/features/scheduling/actions", () => ({ resendInviteAction: vi.fn() }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));

import { ActivityEditModal } from "./ActivityEditModal";

afterEach(cleanup);

const activity = {
  id: "a1",
  subject: "Discovery",
  typeId: "t1",
  priority: null,
  dueAtIso: "2026-07-15T14:30:00.000Z",
  allDay: false,
  durationMinutes: 30,
  location: null,
  done: false,
};

function modalIn(zone: string) {
  return (
    <ViewerTimeZoneProvider value={zone}>
      <ActivityEditModal activity={activity} onClose={vi.fn()} />
    </ViewerTimeZoneProvider>
  );
}

it("sends no new time when the profile timezone changes while the modal is open", async () => {
  const { rerender } = render(modalIn("America/New_York"));
  rerender(modalIn("Europe/Berlin"));
  fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "Renamed" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  await waitFor(() =>
    expect(editActivityAction).toHaveBeenCalledWith({ id: "a1", subject: "Renamed" }, "csrf"),
  );
});
