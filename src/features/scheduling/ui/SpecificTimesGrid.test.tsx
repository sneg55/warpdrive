// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { press, resetServer, server, stubBrowserApis } from "./schedulerTestKit";

vi.mock("@/lib/trpc-client", async () => (await import("./schedulerTestKit")).trpcMock);

import { SpecificTimesGrid } from "./SpecificTimesGrid";

const TOKYO = "Asia/Tokyo";
const TEN = "2030-01-09T01:00:00.000Z";
const HALF_PAST_TEN = "2030-01-09T01:30:00.000Z";

beforeEach(() => {
  resetServer();
  stubBrowserApis();
  vi.useFakeTimers({ now: new Date("2030-01-08T03:00:00Z"), toFake: ["Date"] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const seen = vi.fn<(starts: string[]) => void>();

function Harness({ start = [], duration = 30 }: { start?: string[]; duration?: number }) {
  const [starts, setStarts] = useState(start);
  return (
    <SpecificTimesGrid
      linkId={null}
      zone={TOKYO}
      durationMinutes={duration}
      starts={starts}
      problem={undefined}
      onChange={(next) => {
        seen(next);
        setStarts(next);
      }}
    />
  );
}

const cell = (name: string) => screen.getByRole("button", { name });
const chosen = () =>
  within(screen.getByRole("list", { name: /times chosen/ }))
    .getAllByRole("listitem")
    .map((item) => item.textContent);

describe("SpecificTimesGrid", () => {
  it("shows this week in the named zone and asks for that week's busy times", () => {
    render(<Harness />);
    expect(screen.getByText("Times in Asia/Tokyo")).toBeInTheDocument();
    expect(cell("Monday 7 January 2030, 00:00, past")).toBeInTheDocument();
    expect(cell("Sunday 13 January 2030, 23:30")).toBeInTheDocument();
    expect(server.asked).toHaveBeenCalledWith("ownerBusy", {
      range: { from: "2030-01-06T15:00:00.000Z", to: "2030-01-13T23:00:00.000Z" },
      linkId: null,
    });
  });

  it("keeps a focused half hour clear of the day names that stay on top", () => {
    const { container } = render(<Harness />);
    expect(container.querySelector("[data-times-scroll]")).toHaveClass("scroll-pt-7");
  });

  it("offers a clicked half hour as an instant, lists it, and drops it on a second click", async () => {
    render(<Harness duration={45} />);
    await press("Wednesday 9 January 2030, 10:00");
    expect(seen).toHaveBeenLastCalledWith([TEN]);
    expect(cell("Wednesday 9 January 2030, 10:00")).toHaveAttribute("aria-pressed", "true");
    expect(chosen()).toEqual(["Wed 9 Jan, 10:00 to 10:45"]);
    expect(cell("Stop offering Wed 9 Jan, 10:00")).toHaveStyle({ height: "36px" });

    await press("Wednesday 9 January 2030, 10:00");
    expect(seen).toHaveBeenLastCalledWith([]);
  });

  it("does not offer past or busy half hours", async () => {
    server.answers.ownerBusy = {
      data: {
        warpdrive: [{ start: TEN, end: HALF_PAST_TEN }],
        google: [{ start: "2030-01-10T01:00:00.000Z", end: "2030-01-10T03:00:00.000Z" }],
        problem: null,
      },
    };
    const { container } = render(<Harness />);
    expect(container.querySelectorAll("[data-busy-block]")).toHaveLength(2);
    seen.mockClear();
    await press("Tuesday 8 January 2030, 12:00, past");
    await press("Wednesday 9 January 2030, 10:00, busy");
    await press("Thursday 10 January 2030, 11:30, busy");
    expect(seen).not.toHaveBeenCalled();
  });

  it("moves by week, but not into the past", async () => {
    render(<Harness />);
    expect(cell("Previous week")).toBeDisabled();
    await press("Next week");
    expect(cell("Monday 14 January 2030, 09:00")).toBeInTheDocument();
    await press("Previous week");
    expect(cell("Monday 7 January 2030, 09:00, past")).toBeInTheDocument();
  });

  it("opens on the week of the first time still ahead", () => {
    render(<Harness start={["2030-01-01T01:00:00.000Z", "2030-01-23T01:00:00.000Z"]} />);
    expect(cell("Wednesday 23 January 2030, 10:00")).toHaveAttribute("aria-pressed", "true");
    expect(chosen()).toEqual(["Tue 1 Jan, 10:00 to 10:30Passed", "Wed 23 Jan, 10:00 to 10:30"]);
  });

  it("allows overlapping times but flags them", async () => {
    render(<Harness duration={60} start={[TEN]} />);
    await press("Wednesday 9 January 2030, 10:30");
    expect(seen).toHaveBeenLastCalledWith([TEN, HALF_PAST_TEN]);
    expect(screen.getAllByText("Overlaps another time")).toHaveLength(2);
  });

  it("stops at 20 with a message", async () => {
    const many = Array.from({ length: 20 }, (_, i) =>
      new Date(Date.UTC(2030, 0, 10, 0, i * 30)).toISOString(),
    );
    render(<Harness start={many} />);
    seen.mockClear();
    await press("Wednesday 9 January 2030, 10:00");
    expect(seen).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("You can offer up to 20 times.");

    await userEvent.click(screen.getAllByRole("button", { name: /^Remove / })[0] as HTMLElement);
    expect(seen.mock.lastCall?.[0]).toHaveLength(19);
    expect(screen.queryByText(/You can offer up to 20 times/)).not.toBeInTheDocument();
  });

  it("can be used with the arrow keys, from one tab stop", async () => {
    render(<Harness />);
    const start = cell("Wednesday 9 January 2030, 09:30");
    start.focus();
    await userEvent.keyboard("{ArrowDown}{ArrowRight}");
    expect(cell("Thursday 10 January 2030, 10:00")).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(seen).toHaveBeenLastCalledWith(["2030-01-10T01:00:00.000Z"]);
    const stops = screen
      .getAllByRole("button", { name: /January 2030, / })
      .filter((button) => button.tabIndex === 0);
    expect(stops).toEqual([cell("Thursday 10 January 2030, 10:00")]);
  });

  it("keeps the focus in the list after a removal", async () => {
    render(<Harness start={[TEN, "2030-01-10T01:00:00.000Z"]} />);
    await press("Remove Wed 9 Jan, 10:00");
    expect(cell("Remove Thu 10 Jan, 10:00")).toHaveFocus();
    await press("Remove Thu 10 Jan, 10:00");
    expect(screen.getByText("Click a free half hour to offer it.")).toHaveFocus();
  });

  it("still lets times be chosen when a calendar cannot be read", async () => {
    server.answers.ownerBusy = { data: { warpdrive: [], google: [], problem: "E_SCHED_013" } };
    const { rerender } = render(<Harness />);
    expect(screen.getByText(/Your Google Calendar could not be read/)).toBeInTheDocument();
    server.answers.ownerBusy = { isError: true };
    rerender(<Harness />);
    expect(screen.getByText(/^Your calendar could not be read/)).toBeInTheDocument();
    await press("Wednesday 9 January 2030, 10:00");
    expect(seen).toHaveBeenLastCalledWith([TEN]);
  });
});
