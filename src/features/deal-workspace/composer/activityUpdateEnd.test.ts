import { describe, expect, it } from "vitest";
import type { EditableActivity } from "@/features/activities/getForEdit";
import { localZone } from "@/test/localZone";
import { type ActivityDraft, buildActivityUpdateInput, draftOf } from "./composerHelpers";

const START = new Date(2026, 7, 3, 10, 0);
const END = new Date(2026, 7, 3, 10, 45);

const STORED: EditableActivity = {
  id: "a1",
  typeId: "t1",
  subject: "Sync",
  priority: null,
  dueAt: START.toISOString(),
  allDay: false,
  endAt: null,
  durationMinutes: null,
  location: "HQ",
  note: "<p>Agenda</p>",
  videoCallUrl: "https://call.example.com/x",
  assigneeId: "u1",
  done: false,
  dealId: "d1",
  personId: null,
  orgId: "o1",
  guestPersonIds: ["p1", "p2"],
  participantUserIds: [],
  dealTitle: null,
  personName: null,
  orgName: null,
};

function sent(stored: Partial<EditableActivity>, change: Partial<ActivityDraft>) {
  const opened = draftOf({ ...STORED, ...stored }, localZone());
  return buildActivityUpdateInput("a1", opened, { ...opened, ...change }, localZone());
}

const timed = { endAt: END.toISOString() };

describe("what an edited activity is saved with", () => {
  it("is nothing when nothing changed", () => {
    expect(sent({}, {})).toBeNull();
    expect(sent(timed, {})).toBeNull();
    expect(sent({ allDay: true }, {})).toBeNull();
    expect(sent({}, { subject: " Sync ", participants: ["p2", "p1"] })).toBeNull();
  });

  it("is nothing for a start stored with seconds that the form cannot show", () => {
    expect(sent({ dueAt: new Date(2026, 7, 3, 10, 0, 42).toISOString() }, {})).toBeNull();
  });

  it.each<[string, Partial<ActivityDraft>, object]>([
    ["subject", { subject: "Renamed" }, { subject: "Renamed" }],
    ["type", { typeId: "t2" }, { typeId: "t2" }],
    ["priority", { priority: "high" }, { priority: "high" }],
    ["location", { location: "" }, { location: null }],
    ["note", { note: "<p>New</p>" }, { note: "<p>New</p>" }],
    ["emptied note", { note: "<p></p>" }, { note: null }],
    ["video call", { videoCallUrl: "" }, { videoCallUrl: null }],
    ["assignee", { ownerId: "u2" }, { assigneeId: "u2" }],
    ["done state", { done: true }, { done: true }],
    ["guests", { participants: ["p1"] }, { guestPersonIds: ["p1"] }],
    ["links", { links: { deal: "d1", person: null, org: null } }, { orgId: null }],
  ])("is only the %s when only that changed", (_name, change, fields) => {
    expect(sent({}, change)).toEqual({ id: "a1", ...fields });
  });

  it("reopens an activity that was opened as done", () => {
    expect(sent({ done: true }, { done: false })).toEqual({ id: "a1", done: false });
    expect(sent({ done: true }, {})).toBeNull();
  });

  it("is the start alone when a start without an end moves", () => {
    expect(sent({}, { startTime: "11:00" })).toEqual({
      id: "a1",
      dueAt: new Date(2026, 7, 3, 11, 0).toISOString(),
      allDay: false,
    });
  });
});

describe("the end an edited activity is saved with", () => {
  it("is cleared with its length when the activity becomes all-day", () => {
    expect(sent({}, { startTime: "" })).toMatchObject({
      allDay: true,
      endAt: null,
      durationMinutes: null,
    });
  });

  it("is left out when an all-day activity moves to another day", () => {
    const input = sent({ allDay: true }, { startDate: "2026-08-04" });
    expect(input).toMatchObject({ allDay: true });
    expect(input).not.toHaveProperty("endAt");
    expect(input).not.toHaveProperty("durationMinutes");
  });

  it.each([
    ["with its date", { endDate: "2026-08-03", endTime: "10:20" }],
    ["as a time alone", { endTime: "10:20" }],
  ])("leaves the start and the length to the server when it is added %s", (_, change) => {
    expect(sent({}, change)).toEqual({
      id: "a1",
      endAt: new Date(2026, 7, 3, 10, 20).toISOString(),
    });
  });

  it("has no length when it is on another day", () => {
    expect(sent({}, { endDate: "2026-08-04", endTime: "15:00" })).toEqual({
      id: "a1",
      endAt: new Date(2026, 7, 4, 15, 0).toISOString(),
      durationMinutes: null,
    });
  });

  it("is cleared when the user empties it", () => {
    expect(sent(timed, { endDate: "", endTime: "" })).toMatchObject({
      endAt: null,
      durationMinutes: null,
    });
  });

  it("is sent when it was stored, so moving the start does not shift it", () => {
    expect(sent(timed, { startTime: "10:15" })).toMatchObject({
      endAt: END.toISOString(),
      durationMinutes: 30,
    });
  });
});
