import { describe, expect, it } from "vitest";
import { type ComposerTimes, endsBeforeStart, withStart } from "./composerTimes";

const NEW_YORK = "America/New_York";
const TEN_TO_HALF_PAST: ComposerTimes = {
  startDate: "2026-08-03",
  startTime: "10:00",
  endDate: "",
  endTime: "10:30",
  hiddenLength: null,
};
const ALL_DAY = { startTime: "", endTime: "" };
const from = (times: Partial<ComposerTimes>) => ({ ...TEN_TO_HALF_PAST, ...times });
type StartChange = Parameters<typeof withStart>[1];

describe("the shown end when the start changes", () => {
  it.each<[string, Partial<ComposerTimes>, StartChange, Partial<ComposerTimes>]>([
    ["keeps the length", {}, { startTime: "14:00" }, { endDate: "", endTime: "14:30" }],
    ["stays undated on a new day", {}, { startDate: "2026-08-05" }, { endDate: "" }],
    [
      "gets a date past midnight",
      {},
      { startTime: "23:45" },
      { endDate: "2026-08-04", endTime: "00:15" },
    ],
    [
      "loses that date again when it is back on the start's day",
      { startTime: "23:45", endDate: "2026-08-04", endTime: "00:15" },
      { startTime: "10:00" },
      { endDate: "", endTime: "10:30" },
    ],
    [
      "keeps a date shown on the start's day",
      { endDate: "2026-08-03" },
      { startDate: "2026-08-05" },
      { endDate: "2026-08-05", endTime: "10:30" },
    ],
    [
      "keeps the length of several days",
      { endDate: "2026-08-05", endTime: "17:00" },
      { startDate: "2026-08-10" },
      { endDate: "2026-08-12", endTime: "17:00" },
    ],
    [
      "keeps the length over a clock change",
      { startDate: "2026-03-07" },
      { startDate: "2026-03-08", startTime: "01:45" },
      { endDate: "", endTime: "03:15" },
    ],
    [
      "stays where it is when it was not after the start",
      { endTime: "09:00" },
      { startTime: "08:00" },
      { endTime: "09:00" },
    ],
    ["stays empty", { endTime: "" }, { startTime: "14:00" }, { endDate: "", endTime: "" }],
    [
      "stays when the first start time is typed",
      { startTime: "" },
      { startTime: "10:00" },
      { endTime: "10:30" },
    ],
    [
      "moves by whole days for an all-day activity",
      { startTime: "", endDate: "2026-08-05", endTime: "00:00" },
      { startDate: "2026-11-02" },
      { endDate: "2026-11-04", endTime: "00:00" },
    ],
  ])("%s", (_name, shown, change, expected) => {
    expect(withStart(from(shown), change, NEW_YORK)).toMatchObject({ ...change, ...expected });
  });

  it("is empty while the start has no time, and comes back with the next one", () => {
    const cleared = withStart(from({}), { startTime: "" }, NEW_YORK);
    expect(cleared).toMatchObject({ endDate: "", endTime: "" });

    const nextDay = withStart(cleared, { startDate: "2026-08-04" }, NEW_YORK);
    expect(withStart(nextDay, { startTime: "15:00" }, NEW_YORK)).toMatchObject({
      endDate: "",
      endTime: "15:30",
    });
  });

  it("keeps the last day when an activity of several days becomes all-day", () => {
    const shown = from({ endDate: "2026-08-05", endTime: "17:00" });
    const cleared = withStart(shown, { startTime: "" }, NEW_YORK);

    expect(cleared).toMatchObject({ endDate: "2026-08-05", endTime: "" });
    expect(withStart(cleared, { startTime: "10:00" }, NEW_YORK)).toMatchObject({
      endDate: "2026-08-05",
      endTime: "17:00",
    });
  });
});

describe("an end that is refused", () => {
  it.each<[boolean, string, Partial<ComposerTimes>]>([
    [false, "is after the start", {}],
    [true, "is at the start", { endTime: "10:00" }],
    [false, "is at the start, with its date", { endDate: "2026-08-03", endTime: "10:00" }],
    [true, "is before the start, with its date", { endDate: "2026-08-03", endTime: "09:00" }],
    [true, "is on an earlier day", { endDate: "2026-08-02" }],
    [false, "is earlier in the day, on a later day", { endDate: "2026-08-04", endTime: "09:00" }],
    [false, "is empty", { endTime: "" }],
    [false, "has a time while the activity is all-day", { startTime: "", endTime: "09:00" }],
    [false, "is the last day of an all-day activity", { ...ALL_DAY, endDate: "2026-08-03" }],
    [true, "is a day before an all-day activity", { ...ALL_DAY, endDate: "2026-08-02" }],
  ])("%s when it %s", (refused, _name, times) => {
    expect(endsBeforeStart(from(times), NEW_YORK)).toBe(refused);
  });
});
