// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LINK_ID, press, resetServer, server, stubBrowserApis } from "./schedulerTestKit";

vi.mock("@/lib/trpc-client", async () => (await import("./schedulerTestKit")).trpcMock);

import { SpecificTimesGrid } from "./SpecificTimesGrid";

const CLASH = "Clashes with your calendar";
const TEN = "2030-01-09T01:00:00.000Z";
const NOON = "2030-01-09T03:00:00.000Z";

beforeEach(() => {
  resetServer();
  stubBrowserApis();
  vi.useFakeTimers({ now: new Date("2030-01-08T03:00:00Z"), toFake: ["Date"] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Harness({ start, zone = "Asia/Tokyo" }: { start: string[]; zone?: string }) {
  const [starts, setStarts] = useState(start);
  return (
    <SpecificTimesGrid
      linkId={LINK_ID}
      zone={zone}
      durationMinutes={45}
      starts={starts}
      problem={undefined}
      onChange={setStarts}
    />
  );
}

function busy(start: string, end: string): void {
  server.answers.ownerBusy = {
    data: { warpdrive: [{ start, end }], google: [], problem: null },
  };
}
const row = (text: RegExp) =>
  within(screen.getByRole("list", { name: /times chosen/ }))
    .getAllByRole("listitem")
    .find((item) => text.test(item.textContent));

describe("a chosen time that runs into something busy", () => {
  it("is marked on its own row and summed up above, as a warning", () => {
    busy("2030-01-09T01:30:00.000Z", "2030-01-09T02:00:00.000Z");
    render(<Harness start={[TEN, NOON]} />);

    expect(row(/10:00 to/)).toHaveTextContent(CLASH);
    expect(row(/12:00 to/)).not.toHaveTextContent(CLASH);
    const summary = screen.getByText(/^1 chosen time runs into something on your calendar/);
    for (const warning of [summary, screen.getByText(CLASH)]) {
      expect(warning).toHaveClass("border-warning/40");
      expect(warning).not.toHaveClass("text-destructive");
    }
  });

  it("does not count when it has passed", () => {
    busy("2030-01-08T01:00:00.000Z", "2030-01-08T02:00:00.000Z");
    render(<Harness start={["2030-01-08T01:00:00.000Z", TEN]} />);
    expect(row(/Passed/)).toBeDefined();
    expect(screen.queryByText(CLASH)).not.toBeInTheDocument();
    expect(screen.queryByText(/runs into something/)).not.toBeInTheDocument();
  });

  it("is looked for in every week with a chosen time, leaving out the link's own booking", () => {
    render(<Harness start={["2030-01-01T01:00:00.000Z", TEN, "2030-01-23T01:00:00.000Z"]} />);
    expect(server.asked.mock.calls.filter(([name]) => name === "ownerBusy")).toEqual(
      expect.arrayContaining([
        [
          "ownerBusy",
          {
            range: { from: "2030-01-06T15:00:00.000Z", to: "2030-01-13T23:00:00.000Z" },
            linkId: LINK_ID,
          },
        ],
        [
          "ownerBusy",
          {
            range: { from: "2030-01-20T15:00:00.000Z", to: "2030-01-27T23:00:00.000Z" },
            linkId: LINK_ID,
          },
        ],
      ]),
    );
    const weeks = new Set(server.asked.mock.calls.map(([, input]) => JSON.stringify(input)));
    expect(weeks.size).toBe(2);
  });
});

it("shows overlaps as warnings too, and not against a time that has passed", () => {
  render(<Harness start={["2030-01-08T02:45:00.000Z", "2030-01-08T03:15:00.000Z"]} />);
  expect(screen.queryByText("Overlaps another time")).not.toBeInTheDocument();
  cleanup();
  render(<Harness start={[TEN, "2030-01-09T01:30:00.000Z"]} />);
  for (const mark of screen.getAllByText("Overlaps another time")) {
    expect(mark).toHaveClass("border-warning/40");
  }
});

it("offers a time in the repeated hour of the autumn clock change", async () => {
  vi.setSystemTime(new Date("2030-10-21T08:00:00Z"));
  render(<Harness start={[]} zone="Europe/Berlin" />);
  await press("Sunday 27 October 2030, 02:30");

  expect(row(/27 Oct/)).toHaveTextContent("Sun 27 Oct, 02:30 (UTC+2) to 02:15 (UTC+1)");
  expect(
    screen.getByRole("button", { name: "Stop offering Sun 27 Oct, 02:30 (UTC+2)" }),
  ).toHaveStyle({ top: "120px", height: "36px" });
  await press("Sunday 27 October 2030, 03:00");
  expect(row(/03:00 to 03:45/)).toBeDefined();
});
