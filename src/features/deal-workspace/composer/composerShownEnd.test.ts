import { describe, expect, it } from "vitest";
import type { EditableActivity } from "@/features/activities/getForEdit";
import { buildActivityUpdateInput, draftOf } from "./composerHelpers";

const NEW_YORK = "America/New_York";

const STORED: EditableActivity = {
  id: "a1",
  typeId: "t1",
  subject: "Sync",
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

describe("the end shown for an activity stored with a length only", () => {
  it.each<[string, Partial<EditableActivity>, object]>([
    ["on the start's day", {}, { endDate: "", endTime: "10:30" }],
    [
      "after midnight, with its date",
      { dueAt: "2026-08-04T03:45:00.000Z" },
      { endDate: "2026-08-04", endTime: "00:15" },
    ],
    ["not at all for an all-day activity", { allDay: true }, { endDate: "", endTime: "" }],
    ["not at all without a length", { durationMinutes: null }, { endDate: "", endTime: "" }],
    [
      "from the stored end when there is one",
      { endAt: "2026-08-03T15:00:00.000Z" },
      { endDate: "2026-08-03", endTime: "11:00" },
    ],
  ])("is %s", (_name, stored, end) => {
    const opened = draftOf({ ...STORED, ...stored }, NEW_YORK);

    expect(opened).toMatchObject(end);
    expect(buildActivityUpdateInput("a1", opened, { ...opened }, NEW_YORK)).toBeNull();
  });
});
