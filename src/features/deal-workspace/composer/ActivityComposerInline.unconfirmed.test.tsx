// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { EditableActivity } from "@/features/activities/getForEdit";
import { ViewerTimeZoneProvider } from "@/lib/useViewerZone";

const { editActivityAction, promptAfterDone } = vi.hoisted(() => ({
  editActivityAction: vi.fn<(input: object, csrf: string) => Promise<unknown>>(),
  promptAfterDone: vi.fn(),
}));
vi.mock("next/navigation", () => ({ unstable_isUnrecognizedActionError: () => false }));
vi.mock("@/features/activities/actions", () => ({
  createActivityAction: vi.fn(),
  editActivityAction,
}));
vi.mock("@/features/activities/followUpAfterDone", async () => ({
  ...(await import("@/features/activities/followUpLinks")),
  useFollowUpAfterDone: () => promptAfterDone,
}));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("@/features/email/composer/RichTextBodyLazy", () => ({ RichTextBody: () => null }));
vi.mock("@/lib/trpc-client", () => {
  const answer = (data: unknown) => ({ useQuery: () => ({ data }) });
  const invalidate = () => Promise.resolve();
  return {
    trpc: {
      useUtils: () => ({ activities: { dayLoad: { invalidate }, listRows: { invalidate } } }),
      activities: {
        listTypes: answer([{ id: "t1", key: "meeting", name: "Meeting" }]),
        availability: answer({ busy: false }),
        dayLoad: answer(undefined),
      },
      identity: { assignableUsers: answer([{ id: "u1", name: "Me" }]) },
      contacts: { listPeopleForOrg: answer([]) },
    },
  };
});

import { ActivityComposerInline } from "./ActivityComposerInline";

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  editActivityAction.mockResolvedValue({ ok: true });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const STORED: EditableActivity = {
  id: "act-1",
  typeId: "t1",
  subject: "Intro call",
  priority: null,
  dueAt: "2026-08-03T14:00:00.000Z",
  allDay: false,
  endAt: null,
  durationMinutes: 30,
  location: "HQ",
  note: null,
  videoCallUrl: null,
  assigneeId: "u1",
  done: false,
  dealId: "d1",
  personId: null,
  orgId: null,
  guestPersonIds: [],
  participantUserIds: [],
  dealTitle: null,
  personName: null,
  orgName: null,
};

const onCreated = vi.fn();

function open(stored: Partial<EditableActivity> = {}): void {
  render(
    <ViewerTimeZoneProvider value="America/New_York">
      <ActivityComposerInline
        dealId="d1"
        personId={null}
        orgId={null}
        onCreated={onCreated}
        editing={{ ...STORED, ...stored }}
      />
    </ViewerTimeZoneProvider>,
  );
}

function type(label: string, value: string): void {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.blur(screen.getByLabelText(label));
}
const toggleDone = () => fireEvent.click(screen.getByRole("checkbox", { name: "Mark as done" }));

async function saveAndLoseTheAnswer(): Promise<void> {
  editActivityAction.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("E_UI_003");
}

async function saveAgain(): Promise<unknown> {
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await vi.waitFor(() => expect(onCreated).toHaveBeenCalled());
  return editActivityAction.mock.lastCall?.[0];
}

const START = { dueAt: STORED.dueAt, allDay: false };

it.each<[string, () => void, () => void, object]>([
  [
    "the subject",
    () => type("Subject", "Renamed"),
    () => type("Subject", "Intro call"),
    { subject: "Intro call" },
  ],
  ["the done state", toggleDone, toggleDone, { done: false }],
  [
    "the start",
    () => type("Start time", "15:00"),
    () => type("Start time", "10:00"),
    { ...START, endAt: null, durationMinutes: 30 },
  ],
  [
    "the end",
    () => type("End time", "11:00"),
    () => type("End time", "10:30"),
    { durationMinutes: 30 },
  ],
])("sends %s again after putting it back when the first save got no answer", async (_, change, putBack, sent) => {
  open();
  change();
  await saveAndLoseTheAnswer();
  putBack();

  expect(await saveAgain()).toEqual({ id: "act-1", ...sent });
});

it("clears an end again when the activity had none", async () => {
  open({ durationMinutes: null });
  type("End time", "11:00");
  await saveAndLoseTheAnswer();
  type("End time", "");

  expect(await saveAgain()).toEqual({ id: "act-1", endAt: null, durationMinutes: null });
});

it("sends every field of two unanswered saves, but no other", async () => {
  open();
  type("Subject", "Renamed");
  await saveAndLoseTheAnswer();
  type("Subject", "Intro call");
  type("Location", "Room 1");
  await saveAndLoseTheAnswer();
  type("Location", "HQ");

  expect(await saveAgain()).toEqual({ id: "act-1", subject: "Intro call", location: "HQ" });
});

it("remembers an unanswered save after a later one was refused", async () => {
  open();
  type("Subject", "Renamed");
  await saveAndLoseTheAnswer();
  editActivityAction.mockResolvedValueOnce({ ok: false, error: { id: "E_DB_003" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await vi.waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("E_DB_003"));
  type("Subject", "Intro call");

  expect(await saveAgain()).toEqual({ id: "act-1", subject: "Intro call" });
});

it("offers no follow-up for an activity that was done all along", async () => {
  open({ done: true });
  toggleDone();
  await saveAndLoseTheAnswer();
  toggleDone();

  expect(await saveAgain()).toEqual({ id: "act-1", done: true });
  expect(promptAfterDone).not.toHaveBeenCalled();
});
