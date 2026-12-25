import { describe, expect, it } from "vitest";
import { emptyWeek, generalInput, specificInput } from "./linkTestInputs";
import { linkInput, windowsProblem } from "./schemas";

const TYPE = "00000000-0000-4000-8000-000000000001";
const general = (patch: object) => linkInput.safeParse({ ...generalInput(TYPE), ...patch });
const specific = (patch: object) => linkInput.safeParse({ ...specificInput(TYPE), ...patch });
const field = (i: number, label = "Company size") => ({ id: `f${i}`, label, required: false });
const fields = (n: number) => Array.from({ length: n }, (_, i) => field(i));
const starts = (n: number) =>
  Array.from({ length: n }, (_, i) => new Date(Date.UTC(2030, 0, 1, i)).toISOString());
const monday = (...windows: [number, number][]) => ({
  weeklyHours: {
    ...emptyWeek,
    1: windows.map(([startMinute, endMinute]) => ({ startMinute, endMinute })),
  },
});

const edges: [string, (v: number | string) => object, (number | string)[], (number | string)[]][] =
  [
    [
      "meetingName",
      (v) => ({ meetingName: v }),
      ["a", "a".repeat(120)],
      ["", "  ", "a".repeat(121)],
    ],
    ["durationMinutes", (v) => ({ durationMinutes: v }), [5, 480], [0, 4, 481, 30.5]],
    ["description", (v) => ({ description: v }), ["a".repeat(2000)], ["a".repeat(2001)]],
    ["location", (v) => ({ location: v }), ["a".repeat(255)], ["a".repeat(256)]],
    ["companyName", (v) => ({ companyName: v }), ["a".repeat(200)], ["a".repeat(201)]],
    ["footer", (v) => ({ footer: v }), ["a".repeat(500)], ["a".repeat(501)]],
    ["bufferBeforeMinutes", (v) => ({ bufferBeforeMinutes: v }), [0, 240], [-1, 241]],
    ["bufferAfterMinutes", (v) => ({ bufferAfterMinutes: v }), [0, 240], [-1, 241]],
    ["minimumNoticeMinutes", (v) => ({ minimumNoticeMinutes: v }), [0, 43200], [-1, 43201]],
    ["daysAhead", (v) => ({ daysAhead: v }), [1, 365], [0, 366]],
  ];

describe("linkInput field limits", () => {
  it.each(edges)("holds %s to its edges", (_name, patch, accepted, refused) => {
    for (const value of accepted) expect(general(patch(value)).success).toBe(true);
    for (const value of refused) expect(general(patch(value)).success).toBe(false);
  });

  it("fills the defaults and stores blank optional text as null", () => {
    expect(general({ description: "  ", meetingName: " Demo " }).data).toMatchObject({
      meetingName: "Demo",
      durationMinutes: 30,
      description: null,
      location: null,
      companyName: null,
      footer: null,
      videoMode: "google_meet",
      videoUrl: null,
      inviteeFields: [],
      bufferBeforeMinutes: 0,
      bufferAfterMinutes: 0,
      minimumNoticeMinutes: 240,
      daysAhead: 60,
      openFrom: null,
      openUntil: null,
    });
  });

  it("allows 10 invitee fields with trimmed labels up to 100 characters and unique ids", () => {
    expect(general({ inviteeFields: fields(10) }).success).toBe(true);
    expect(general({ inviteeFields: fields(11) }).success).toBe(false);
    expect(general({ inviteeFields: [field(1, "a".repeat(100))] }).success).toBe(true);
    expect(general({ inviteeFields: [field(1, "a".repeat(101))] }).success).toBe(false);
    expect(general({ inviteeFields: [field(1, "  ")] }).success).toBe(false);
    expect(general({ inviteeFields: [field(1), field(1)] }).success).toBe(false);
  });

  it("requires an https URL for a fixed video link and drops it otherwise", () => {
    const fixed = { videoMode: "fixed_url" };
    expect(general(fixed).success).toBe(false);
    expect(general({ ...fixed, videoUrl: "http://zoom.us/j/1" }).success).toBe(false);
    expect(general({ ...fixed, videoUrl: "zoom.us/j/1" }).success).toBe(false);
    expect(general({ ...fixed, videoUrl: "https://zoom.us/j/1" }).data?.videoUrl).toBe(
      "https://zoom.us/j/1",
    );
    expect(general({ videoMode: "none", videoUrl: "https://zoom.us/j/1" }).data?.videoUrl).toBe(
      null,
    );
  });

  const videoUrlOf = (videoUrl: string) => general({ videoMode: "fixed_url", videoUrl });

  it("stores a fixed video URL in its canonical form", () => {
    expect(videoUrlOf("https://Zoom.US/j/a b").data?.videoUrl).toBe("https://zoom.us/j/a%20b");
  });

  it.each([
    "https:zoom.us/j/1",
    "https:/zoom.us",
    "https://zoom.us/j/1\nhttps://evil.example",
    "https://zoom.us/j/\t1",
    "https://",
  ])("refuses the video URL %j", (videoUrl) => {
    expect(videoUrlOf(videoUrl).success).toBe(false);
  });

  it("holds a fixed video URL to 2048 characters as stored", () => {
    const base = "https://zoom.us/";
    expect(videoUrlOf(base + "a".repeat(2048 - base.length)).success).toBe(true);
    expect(videoUrlOf(base + "a".repeat(2049 - base.length)).success).toBe(false);
  });
});

describe("linkInput weekly hours", () => {
  it.each([
    ["overlapping", monday([540, 660], [600, 720])],
    ["overlapping when listed out of order", monday([600, 720], [540, 660])],
    ["empty window", monday([540, 540])],
    ["reversed window", monday([600, 540])],
    ["before midnight", monday([-1, 60])],
    ["past midnight", monday([1380, 1441])],
    ["part minute", monday([540.5, 600])],
    ["no window all week", { weeklyHours: emptyWeek }],
    ["a missing weekday", { weeklyHours: { 1: [{ startMinute: 540, endMinute: 600 }] } }],
  ])("refuses %s", (_name, patch) => {
    expect(general(patch).success).toBe(false);
  });

  it("allows windows that only touch and a whole day, stored in order", () => {
    expect(general(monday([600, 1440], [0, 600])).data).toMatchObject(
      monday([0, 600], [600, 1440]),
    );
  });
});

describe("linkInput zones and dates", () => {
  it("refuses an unknown zone and stores the primary name of a legacy one", () => {
    expect(general({ timeZone: "Mars/Olympus" }).success).toBe(false);
    expect(general({ timeZone: "" }).success).toBe(false);
    expect(general({ timeZone: "Europe/Kiev" }).data).toMatchObject({ timeZone: "Europe/Kyiv" });
  });

  it("allows one open day but not a range that ends before it starts", () => {
    const day = "2030-01-02";
    expect(general({ openFrom: day, openUntil: day }).success).toBe(true);
    expect(general({ openFrom: day, openUntil: "2030-01-01" }).success).toBe(false);
    expect(general({ openFrom: "2030-02-30" }).success).toBe(false);
  });

  it.each(["openFrom", "openUntil"])("holds %s to the years 2000 to 2100", (name) => {
    for (const day of ["2000-01-01", "2100-12-31"]) {
      expect([day, general({ [name]: day }).success]).toEqual([day, true]);
    }
    for (const day of ["0026-12-31", "1999-12-31", "2101-01-01"]) {
      expect([day, general({ [name]: day }).success]).toEqual([day, false]);
    }
  });
});

describe("linkInput problems", () => {
  it("names every wrong field at once", () => {
    const wrong = general({
      meetingName: "",
      videoMode: "fixed_url",
      videoUrl: "zoom.us",
      openFrom: "2030-01-02",
      openUntil: "2030-01-01",
    });
    expect(wrong.error?.issues.map((issue) => issue.path[0]).sort()).toEqual([
      "meetingName",
      "openUntil",
      "videoUrl",
    ]);
  });

  it.each([
    [[], null],
    [
      [
        [540, 600],
        [600, 660],
      ],
      null,
    ],
    [[[600, 540]], "reversed"],
    [[[540, 540]], "reversed"],
    [
      [
        [600, 720],
        [540, 660],
      ],
      "overlap",
    ],
  ] as const)("calls the windows %j %s", (windows, problem) => {
    const day = windows.map(([startMinute, endMinute]) => ({ startMinute, endMinute }));
    expect(windowsProblem(day)).toBe(problem);
  });
});

describe("linkInput offered starts", () => {
  it("takes 1 to 20 distinct instants, stored sorted in one form", () => {
    expect(specific({ offeredStarts: [] }).success).toBe(false);
    expect(specific({ offeredStarts: starts(20) }).success).toBe(true);
    expect(specific({ offeredStarts: starts(21) }).success).toBe(false);
    expect(specific({ offeredStarts: ["2030-01-02 10:00"] }).success).toBe(false);
    const sameTwice = [
      "2030-01-02T10:00:00Z",
      "2030-01-01T10:00:00.000Z",
      "2030-01-02T12:00:00+02:00",
    ];
    expect(specific({ offeredStarts: sameTwice }).data).toMatchObject({
      offeredStarts: ["2030-01-01T10:00:00.000Z", "2030-01-02T10:00:00.000Z"],
    });
  });
});
