import { describe, expect, it } from "vitest";
import { linkInput } from "../schemas";
import { draftOfLink, type LinkDraft, newDraft, toLinkInput } from "./linkDraft";
import { problemsIn } from "./linkProblems";
import { SCHEDULER_STRINGS } from "./strings";

const P = SCHEDULER_STRINGS.problems;
const TYPE = "00000000-0000-4000-8000-000000000001";
const defaults = { companyName: "Acme", activityTypeId: TYPE, timeZone: "Asia/Tokyo" };
const NOW = new Date("2030-01-01T00:00:00Z");
const TEN = "2030-01-08T10:00:00.000Z";

const general = (patch: Partial<LinkDraft> = {}): LinkDraft => ({
  ...newDraft("general", defaults),
  meetingName: "Intro call",
  ...patch,
});
const specific = (patch: Partial<LinkDraft> = {}): LinkDraft => ({
  ...newDraft("specific", defaults),
  meetingName: "Pricing review",
  offeredStarts: [TEN],
  ...patch,
});
const problems = (draft: LinkDraft, keptStarts: string[] = []) =>
  problemsIn(draft, { now: NOW, keptStarts });
const window = (from: string, to: string) => ({ key: `${from}${to}`, from, to });
const on = (day: "1" | "6", ...windows: ReturnType<typeof window>[]) =>
  general({ week: { ...newDraft("general", defaults).week, [day]: windows } });

describe("a new draft", () => {
  it("starts with Monday to Friday 09:00 to 17:00 and the default rules", () => {
    const nineToFive = [{ startMinute: 540, endMinute: 1020 }];
    expect(linkInput.parse(toLinkInput(general()))).toEqual({
      kind: "general",
      meetingName: "Intro call",
      durationMinutes: 30,
      description: null,
      location: null,
      videoMode: "google_meet",
      videoUrl: null,
      companyName: "Acme",
      footer: null,
      activityTypeId: TYPE,
      inviteeFields: [],
      requiresEmailCode: false,
      timeZone: "Asia/Tokyo",
      weeklyHours: {
        1: nineToFive,
        2: nineToFive,
        3: nineToFive,
        4: nineToFive,
        5: nineToFive,
        6: [],
        7: [],
      },
      bufferBeforeMinutes: 0,
      bufferAfterMinutes: 0,
      minimumNoticeMinutes: 240,
      daysAhead: 60,
      openFrom: null,
      openUntil: null,
    });
    expect(problems(general())).toEqual({ fields: {}, days: {}, questions: {} });
  });

  it("shows four hours of notice as hours", () => {
    expect(general()).toMatchObject({ notice: "4", noticeUnit: "hours" });
  });
});

describe("a stored link", () => {
  const input = linkInput.parse(
    toLinkInput(
      general({
        week: { ...general().week, 6: [window("20:00", "24:00")] },
        notice: "2",
        noticeUnit: "days",
        description: "Hello",
        videoMode: "fixed_url",
        videoUrl: "https://zoom.us/j/1",
      }),
    ),
  );
  if (input.kind !== "general") throw new Error("not general");
  const stored = { ...input, offeredStarts: null };

  it("comes back unchanged through the editor, midnight included", () => {
    const draft = draftOfLink({ ...stored, activityTypeArchived: false });
    expect(draft.week[6]).toMatchObject([{ from: "20:00", to: "24:00" }]);
    expect(draft).toMatchObject({ notice: "2", noticeUnit: "days", description: "Hello" });
    expect(linkInput.parse(toLinkInput(draft))).toEqual(input);
  });

  it("asks for another type when its own was archived", () => {
    const draft = draftOfLink({ ...stored, activityTypeArchived: true });
    expect(draft.activityTypeId).toBe("");
    expect(problems(draft).fields).toEqual({ activityTypeId: P.archivedType });
  });
});

describe("problems by field", () => {
  it.each<[string, Partial<LinkDraft>, object]>([
    ["a blank name", { meetingName: " " }, { meetingName: P.meetingName }],
    ["a long name", { meetingName: "a".repeat(121) }, { meetingName: P.tooLong(120) }],
    ["a blank duration", { duration: "" }, { durationMinutes: P.duration }],
    ["a part minute", { duration: "30.5" }, { durationMinutes: P.duration }],
    ["a long description", { description: "a".repeat(2001) }, { description: P.tooLong(2000) }],
    ["a bad video link", { videoMode: "fixed_url", videoUrl: "x" }, { videoUrl: P.videoUrl }],
    ["no type", { activityTypeId: "" }, { activityTypeId: P.activityType }],
    ["a long buffer", { bufferBefore: "241" }, { bufferBeforeMinutes: P.buffer }],
    ["too much notice", { notice: "31", noticeUnit: "days" }, { minimumNoticeMinutes: P.notice }],
    ["no days ahead", { daysAhead: "0" }, { daysAhead: P.daysAhead }],
    [
      "days the wrong way round",
      { openFrom: "2030-02-02", openUntil: "2030-02-01" },
      { openUntil: P.dayOrder },
    ],
    ["a day too far off", { openFrom: "2101-01-01" }, { openFrom: P.dayYear }],
  ])("names %s", (_name, patch, fields) => {
    expect(problems(general(patch))).toEqual({ fields, days: {}, questions: {} });
  });

  it("puts wrong hours on their own day", () => {
    const wrong = (...windows: ReturnType<typeof window>[]) => problems(on("6", ...windows)).days;
    expect(wrong(window("17:00", "09:00"))).toEqual({ 6: P.hoursReversed });
    expect(wrong(window("", "09:00"))).toEqual({ 6: P.hoursMissing });
    expect(wrong(window("09:00", "12:00"), window("11:00", "13:00"))).toEqual({
      6: P.hoursOverlap,
    });
    expect(wrong(window("09:00", "12:00"), window("12:00", "24:00"))).toEqual({});
  });

  it("asks for hours when every day is empty", () => {
    const { week } = general();
    const empty = { ...week, 1: [], 2: [], 3: [], 4: [], 5: [] };
    expect(problems(general({ week: empty })).fields).toEqual({ weeklyHours: P.noHours });
  });

  it("puts a blank question's problem on that question", () => {
    const inviteeFields = [
      { id: "a", label: "Company size", required: true },
      { id: "b", label: " ", required: false },
    ];
    expect(problems(general({ inviteeFields })).questions).toEqual({ b: P.question });
  });

  it("asks for a time, and refuses a new time that has passed", () => {
    const old = "2029-12-31T10:00:00.000Z";
    expect(problems(specific()).fields).toEqual({});
    expect(problems(specific({ offeredStarts: [] })).fields).toEqual({ offeredStarts: P.noTimes });
    expect(problems(specific({ offeredStarts: [old, TEN] })).fields).toEqual({
      offeredStarts: P.timePassed,
    });
    expect(problems(specific({ offeredStarts: [old, TEN] }), [old]).fields).toEqual({});
  });
});
