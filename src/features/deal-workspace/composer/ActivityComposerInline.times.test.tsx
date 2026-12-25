// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import type { EditableActivity } from "@/features/activities/getForEdit";
import { ViewerTimeZoneProvider } from "@/lib/useViewerZone";

const { createActivityAction, editActivityAction } = vi.hoisted(() => ({
  createActivityAction: vi.fn(() => Promise.resolve({ ok: true as const })),
  editActivityAction: vi.fn(() => Promise.resolve({ ok: true as const })),
}));
vi.mock("@/features/activities/actions", () => ({ createActivityAction, editActivityAction }));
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
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const HALF_AN_HOUR_AT_TEN: EditableActivity = {
  id: "act-1",
  typeId: "t1",
  subject: "Intro call",
  priority: null,
  dueAt: "2026-08-03T14:00:00.000Z",
  allDay: false,
  endAt: null,
  durationMinutes: 30,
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
  dealTitle: null,
  personName: null,
  orgName: null,
};

function open(editing: EditableActivity | null = HALF_AN_HOUR_AT_TEN) {
  const onCancel = vi.fn();
  render(
    <ViewerTimeZoneProvider value="America/New_York">
      <ActivityComposerInline
        dealId="d1"
        personId={null}
        orgId={null}
        onCreated={vi.fn()}
        onCancel={onCancel}
        editing={editing}
      />
    </ViewerTimeZoneProvider>,
  );
  return onCancel;
}

const field = (name: "Start time" | "End time") => screen.getByLabelText(name);
function type(name: "Start time" | "End time", value: string): void {
  fireEvent.change(field(name), { target: { value } });
  fireEvent.blur(field(name));
}
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));

it("shows the end move with the start and saves what it shows", async () => {
  open();
  expect(field("End time")).toHaveValue("10:30");

  type("Start time", "14:00");
  expect(field("End time")).toHaveValue("14:30");
  save();

  await vi.waitFor(() => expect(editActivityAction).toHaveBeenCalledOnce());
  expect(editActivityAction).toHaveBeenCalledWith(
    {
      id: "act-1",
      dueAt: "2026-08-03T18:00:00.000Z",
      allDay: false,
      endAt: null,
      durationMinutes: 30,
    },
    "csrf",
  );
});

it("leaves the end alone while a start time is still being typed", () => {
  open();
  for (const value of ["1", "14", "14:", "14:3"]) {
    fireEvent.change(field("Start time"), { target: { value } });
    expect(field("End time")).toHaveValue("10:30");
  }
});

it("empties the end with the start time and brings it back, unless the user set another", () => {
  open();
  type("Start time", "");
  expect(field("End time")).toHaveValue("");
  type("Start time", "15:00");
  expect(field("End time")).toHaveValue("15:30");

  type("Start time", "");
  type("End time", "16:00");
  type("End time", "");
  type("Start time", "15:00");
  expect(field("End time")).toHaveValue("");
});

it("sends nothing when the start went over midnight and came back", () => {
  const onCancel = open();
  type("Start time", "23:45");
  expect(field("End time")).toHaveValue("00:15");
  type("Start time", "10:00");
  save();

  expect(onCancel).toHaveBeenCalledOnce();
  expect(editActivityAction).not.toHaveBeenCalled();
});

it("moves the end of a new activity too", async () => {
  open(null);
  type("Start time", "10:00");
  type("End time", "10:45");
  type("Start time", "16:00");
  expect(field("End time")).toHaveValue("16:45");
  save();

  await vi.waitFor(() => expect(createActivityAction).toHaveBeenCalledOnce());
  expect(createActivityAction).toHaveBeenCalledWith(
    expect.objectContaining({ endAt: null, durationMinutes: 45 }),
    "csrf",
  );
});

const END_BEFORE_START = /The end is before the start.*E_ACTIVITY_007/;

it.each(["09:00", "10:00"])("refuses a new activity from 10:00 to %s", async (end) => {
  open(null);
  type("Start time", "10:00");
  type("End time", end);
  save();

  expect(await screen.findByRole("alert")).toHaveTextContent(END_BEFORE_START);
  expect(createActivityAction).not.toHaveBeenCalled();
});

it("refuses an edited end before the start, also when the start changed too", async () => {
  open();
  type("End time", "09:00");
  save();
  expect(await screen.findByRole("alert")).toHaveTextContent(END_BEFORE_START);

  type("Start time", "11:00");
  save();
  expect(await screen.findByRole("alert")).toHaveTextContent(END_BEFORE_START);
  expect(editActivityAction).not.toHaveBeenCalled();
});

it("still saves another field of an activity stored without a length", async () => {
  open({ ...HALF_AN_HOUR_AT_TEN, endAt: HALF_AN_HOUR_AT_TEN.dueAt, durationMinutes: null });
  fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "Renamed" } });
  save();

  await vi.waitFor(() => expect(editActivityAction).toHaveBeenCalledOnce());
  expect(editActivityAction).toHaveBeenCalledWith({ id: "act-1", subject: "Renamed" }, "csrf");
});

it.each<[string, EditableActivity | null]>([
  ["a new activity", null],
  ["an edited one", { ...HALF_AN_HOUR_AT_TEN, allDay: true, durationMinutes: null }],
])("refuses an end time without a start time on %s", async (_, editing) => {
  open(editing);
  type("End time", "11:00");
  save();

  expect(await screen.findByRole("alert")).toHaveTextContent("An end time needs a start time");
  expect(createActivityAction).not.toHaveBeenCalled();
  expect(editActivityAction).not.toHaveBeenCalled();
});

const THREE_DAYS: EditableActivity = {
  ...HALF_AN_HOUR_AT_TEN,
  dueAt: "2026-08-03T04:00:00.000Z",
  allDay: true,
  endAt: "2026-08-05T04:00:00.000Z",
  durationMinutes: null,
};

it("sends nothing for an untouched all-day activity of several days", () => {
  const onCancel = open(THREE_DAYS);
  save();

  expect(onCancel).toHaveBeenCalledOnce();
  expect(editActivityAction).not.toHaveBeenCalled();
});

it("shows no end time for an all-day activity, so its end date can be cleared alone", async () => {
  open(THREE_DAYS);
  expect(field("End time")).toHaveValue("");
  fireEvent.click(screen.getByLabelText("End date"));
  fireEvent.click(screen.getByRole("button", { name: "Clear" }));
  save();

  await vi.waitFor(() => expect(editActivityAction).toHaveBeenCalledOnce());
  expect(editActivityAction).toHaveBeenCalledWith(
    { id: "act-1", endAt: null, durationMinutes: null },
    "csrf",
  );
});
