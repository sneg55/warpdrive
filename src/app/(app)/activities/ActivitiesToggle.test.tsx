// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { SchedulerOnProvider } from "@/features/scheduling/ui/SchedulerOnProvider";
import { ActivitiesToggle } from "./ActivitiesToggle";

afterEach(cleanup);

it.each([
  ["list", "List", ["/activities/calendar", "/activities/scheduler"]],
  ["calendar", "Calendar", ["/activities/list", "/activities/scheduler"]],
  ["scheduler", "Meeting scheduler", ["/activities/list", "/activities/calendar"]],
] as const)("marks %s as the current page and links to the others", (active, label, others) => {
  render(<ActivitiesToggle active={active} />);

  expect(screen.getByText(label)).toHaveAttribute("aria-current", "page");
  expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(others);
});

it("leaves out the scheduler when the company has turned it off", () => {
  render(
    <SchedulerOnProvider on={false}>
      <ActivitiesToggle active="list" />
    </SchedulerOnProvider>,
  );

  expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
    "/activities/calendar",
  ]);
});
