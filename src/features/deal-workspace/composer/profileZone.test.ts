import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type ActivityDraft,
  buildActivityInput,
  buildActivityUpdateInput,
  draftOf,
} from "./composerHelpers";

const PROFILE_ZONE = "America/New_York";

const DRAFT: ActivityDraft = {
  typeId: "t1",
  subject: "Call",
  priority: "",
  startDate: "2026-07-15",
  startTime: "",
  endDate: "",
  endTime: "",
  links: { deal: null, person: null, org: null },
  leadId: null,
  location: "",
  note: "",
  videoCallUrl: "",
  done: false,
  ownerId: "",
  participants: [],
};

const STORED = {
  ...DRAFT,
  dealId: null,
  personId: null,
  orgId: null,
  dueAt: "2026-07-15T15:00:00.000Z",
  allDay: true,
  endAt: null,
  assigneeId: "",
  guestPersonIds: [],
} as unknown as Parameters<typeof draftOf>[0];

describe("activity composer for a New York profile in a Tokyo process", () => {
  beforeEach(() => {
    vi.stubEnv("TZ", "Asia/Tokyo");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("creates start and end in the profile zone", () => {
    const draft = { ...DRAFT, startTime: "09:00", endDate: "2026-07-15", endTime: "10:30" };
    expect(buildActivityInput(draft, PROFILE_ZONE)).toMatchObject({
      dueAt: "2026-07-15T13:00:00.000Z",
      endAt: "2026-07-15T14:30:00.000Z",
      allDay: false,
    });
  });

  it("does not rewrite a stored all-day instant when only the subject changes", () => {
    const opened = draftOf(STORED, PROFILE_ZONE);
    expect(opened).toMatchObject({ startDate: "2026-07-15", startTime: "" });
    const draft = { ...opened, subject: "Call back" };
    expect(buildActivityUpdateInput("a1", opened, draft, PROFILE_ZONE)).toEqual({
      id: "a1",
      subject: "Call back",
    });
  });

  it("writes the new day in the profile zone when the date changes", () => {
    const opened = draftOf(STORED, PROFILE_ZONE);
    const draft = { ...opened, startDate: "2026-07-16" };
    expect(buildActivityUpdateInput("a1", opened, draft, PROFILE_ZONE)).toMatchObject({
      dueAt: "2026-07-16T04:00:00.000Z",
      allDay: true,
    });
  });
});
