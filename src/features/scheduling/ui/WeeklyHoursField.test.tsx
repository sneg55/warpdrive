// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { newDraft, type WeekDraft } from "./linkDraft";
import { dayProblems } from "./linkProblems";
import { press, retype, stubBrowserApis } from "./schedulerTestKit";
import { WeeklyHoursField } from "./WeeklyHoursField";

beforeAll(stubBrowserApis);
afterEach(cleanup);

const draft = newDraft("general", { companyName: null, activityTypeId: null, timeZone: "UTC" });
const seen = vi.fn<(week: WeekDraft) => void>();

function Harness({ start = draft.week }: { start?: WeekDraft }) {
  const [week, setWeek] = useState(start);
  return (
    <WeeklyHoursField
      week={week}
      dayProblems={dayProblems({ ...draft, week })}
      weekProblem={undefined}
      onUncommittedChange={vi.fn()}
      onChange={(next) => {
        seen(next);
        setWeek(next);
      }}
    />
  );
}

const day = (name: string) => within(screen.getByRole("group", { name }));
const hoursOf = (name: string) =>
  day(name)
    .queryAllByRole("textbox")
    .map((box) => (box as HTMLInputElement).value);

describe("WeeklyHoursField", () => {
  it("adds and removes hours on a day", async () => {
    render(<Harness />);
    expect(day("Saturday").getByText("Unavailable")).toBeInTheDocument();

    await press("Add hours on Saturday");
    expect(hoursOf("Saturday")).toEqual(["09:00", "17:00"]);
    await press("Add hours on Saturday");
    expect(hoursOf("Saturday")).toEqual(["09:00", "17:00", "18:00", "19:00"]);
    await press("Remove Saturday 09:00");
    expect(hoursOf("Saturday")).toEqual(["18:00", "19:00"]);
    await press("Remove Saturday 18:00");
    expect(day("Saturday").getByText("Unavailable")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add hours on Saturday" })).toHaveFocus();
  });

  it("copies a day's hours to the days ticked, replacing theirs", async () => {
    render(<Harness />);
    await press("Remove Monday 09:00");
    await press("Add hours on Monday");
    await retype("Monday from", "13:00");
    await press("Copy Monday to other days");

    expect(screen.queryByRole("checkbox", { name: "Monday" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy" })).toBeDisabled();
    await userEvent.click(screen.getByRole("checkbox", { name: "Wednesday" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Sunday" }));
    await press("Copy");

    expect(hoursOf("Wednesday")).toEqual(["13:00", "17:00"]);
    expect(hoursOf("Sunday")).toEqual(["13:00", "17:00"]);
    expect(hoursOf("Tuesday")).toEqual(["09:00", "17:00"]);

    await retype("Monday from", "14:00");
    expect(hoursOf("Wednesday")).toEqual(["13:00", "17:00"]);
  });

  it("shows overlapping and reversed hours on their own day only", async () => {
    render(<Harness />);
    await press("Add hours on Tuesday");
    await userEvent.clear(day("Tuesday").getAllByLabelText("Tuesday from")[1] as HTMLElement);
    await userEvent.type(
      day("Tuesday").getAllByLabelText("Tuesday from")[1] as HTMLElement,
      "16:00",
    );
    await userEvent.tab();
    expect(day("Tuesday").getByText("These hours overlap.")).toBeInTheDocument();
    expect(screen.getAllByText("These hours overlap.")).toHaveLength(1);

    await retype("Friday to", "08:00");
    expect(day("Friday").getByText("The end must be after the start.")).toBeInTheDocument();
    expect(day("Friday").getByLabelText("Friday to")).toHaveAccessibleDescription(
      "The end must be after the start.",
    );
  });

  it("lets a day end at midnight, shown as 24:00", async () => {
    render(<Harness />);
    await retype("Thursday to", "0:00");
    expect(day("Thursday").getByLabelText("Thursday to")).toHaveValue("24:00");
    expect(day("Thursday").queryByText("The end must be after the start.")).not.toBeInTheDocument();
    expect(seen.mock.lastCall?.[0][4]).toMatchObject([{ from: "09:00", to: "24:00" }]);
  });
});
