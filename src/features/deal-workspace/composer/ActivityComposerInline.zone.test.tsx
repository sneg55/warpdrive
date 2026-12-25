// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import type { EditableActivity } from "@/features/activities/getForEdit";
import { ViewerTimeZoneProvider } from "@/lib/useViewerZone";

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  global.ResizeObserver = class {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const { editActivityAction, availabilityQuery } = vi.hoisted(() => ({
  editActivityAction: vi.fn(() => Promise.resolve({ ok: true as const, value: { id: "act-1" } })),
  availabilityQuery: vi.fn<(input: { from: string; to: string }) => { data: undefined }>(() => ({
    data: undefined,
  })),
}));
vi.mock("@/features/activities/actions", () => ({
  createActivityAction: vi.fn(),
  editActivityAction,
}));
vi.mock("@/features/activities/followUpAfterDone", async () => ({
  ...(await import("@/features/activities/followUpLinks")),
  useFollowUpAfterDone: () => vi.fn(),
}));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("@/features/email/composer/RichTextBodyLazy", () => ({ RichTextBody: () => null }));
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    useUtils: () => ({
      activities: {
        dayLoad: { invalidate: () => Promise.resolve() },
        listRows: { invalidate: () => Promise.resolve() },
      },
    }),
    activities: {
      listTypes: { useQuery: () => ({ data: [{ id: "t1", key: "call", name: "Call" }] }) },
      availability: { useQuery: availabilityQuery },
      dayLoad: { useQuery: () => ({ data: undefined }) },
    },
    identity: { assignableUsers: { useQuery: () => ({ data: [] }) } },
    contacts: { listPeopleForOrg: { useQuery: () => ({ data: [] }) } },
  },
}));

import { ActivityComposerInline } from "./ActivityComposerInline";

const stored: EditableActivity = {
  id: "act-1",
  typeId: "t1",
  subject: "Existing sync",
  priority: null,
  dueAt: "2026-08-01T14:00:00.000Z",
  allDay: false,
  endAt: "2026-08-01T15:00:00.000Z",
  durationMinutes: 60,
  location: null,
  note: null,
  videoCallUrl: null,
  assigneeId: "u1",
  done: false,
  dealId: "d1",
  personId: null,
  orgId: null,
  guestPersonIds: [],
  participantUserIds: [],
  dealTitle: "Big deal",
  personName: null,
  orgName: null,
};

function editorIn(zone: string) {
  return (
    <ViewerTimeZoneProvider value={zone}>
      <ActivityComposerInline
        dealId="d1"
        personId={null}
        orgId={null}
        onCreated={vi.fn()}
        editing={stored}
      />
    </ViewerTimeZoneProvider>
  );
}

function openThenSwitchZone(): void {
  const { rerender } = render(editorIn("America/New_York"));
  rerender(editorIn("Europe/Berlin"));
}

it("composes an edited end time in the zone the editor was opened in", async () => {
  openThenSwitchZone();
  const end = screen.getByLabelText("End time");
  fireEvent.change(end, { target: { value: "12:00" } });
  fireEvent.blur(end);
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  await vi.waitFor(() => expect(editActivityAction).toHaveBeenCalled());
  expect(editActivityAction).toHaveBeenCalledWith(
    expect.objectContaining({ id: "act-1", endAt: "2026-08-01T16:00:00.000Z" }),
    "csrf",
  );
});

it("checks availability for the stored meeting time after the profile timezone changes", () => {
  openThenSwitchZone();

  expect(availabilityQuery.mock.lastCall?.[0]).toMatchObject({
    from: "2026-08-01T14:00:00.000Z",
    to: "2026-08-01T15:00:00.000Z",
  });
});
