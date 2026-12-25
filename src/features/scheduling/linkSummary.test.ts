import { describe, expect, it } from "vitest";
import { weeklyHoursSummary } from "./linkSummary";
import { emptyWeek, nineToFive } from "./linkTestInputs";

const afternoon = { startMinute: 780, endMinute: 1020 };
const on = (days: string[], windows = [nineToFive]) =>
  Object.fromEntries(days.map((day) => [day, windows]));

describe("weeklyHoursSummary", () => {
  it("names a run of three or more days as a range", () => {
    expect(weeklyHoursSummary({ ...emptyWeek, ...on(["1", "2", "3", "4", "5"]) })).toBe(
      "Mon to Fri 09:00-17:00",
    );
  });

  it("lists separate days and a run of only two", () => {
    expect(weeklyHoursSummary({ ...emptyWeek, ...on(["2", "4"], [afternoon]) })).toBe(
      "Tue, Thu 13:00-17:00",
    );
    expect(weeklyHoursSummary({ ...emptyWeek, ...on(["6", "7"]) })).toBe("Sat, Sun 09:00-17:00");
  });

  it("mixes a range with a lone day sharing the same hours", () => {
    expect(weeklyHoursSummary({ ...emptyWeek, ...on(["1", "2", "3", "5"]) })).toBe(
      "Mon to Wed, Fri 09:00-17:00",
    );
  });

  it("separates groups, joins windows and writes a midnight end as 24:00", () => {
    const hours = {
      ...emptyWeek,
      ...on(["1", "3"], [{ startMinute: 5, endMinute: 720 }, afternoon]),
      ...on(["2"], [{ startMinute: 1200, endMinute: 1440 }]),
    };
    expect(weeklyHoursSummary(hours)).toBe("Mon, Wed 00:05-12:00, 13:00-17:00; Tue 20:00-24:00");
  });
});
