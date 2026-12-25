// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { Confirmation } from "./Confirmation";
import { bookingView } from "./publicPageTestKit";

afterEach(cleanup);

const CLOCK = { zone: "Europe/Berlin", hour12: false };

it("shows the email, the meeting, its time with that date's UTC offset, and both links", () => {
  render(<Confirmation booking={bookingView} clock={CLOCK} />);
  expect(screen.getByRole("heading", { name: "You're booked." })).toHaveFocus();
  expect(screen.getByText("The calendar invite is on its way to jane@example.com.")).toBeVisible();
  expect(screen.getByText("Intro call with Nick Sawinyh")).toBeVisible();
  expect(screen.getByText("Tue 8 January 2030, 09:00 to 09:30")).toBeVisible();
  expect(screen.getByText("Europe/Berlin (UTC+1)")).toBeVisible();
  for (const name of ["Reschedule", "Cancel"]) {
    expect(screen.getByRole("link", { name })).toHaveAttribute("href", bookingView.managePath);
  }
});

it("uses the offset of the meeting's own date", () => {
  const summer = {
    ...bookingView,
    startsAt: "2030-07-09T07:00:00.000Z",
    endsAt: "2030-07-09T07:30:00.000Z",
  };
  render(<Confirmation booking={summer} clock={CLOCK} />);
  expect(screen.getByText("Tue 9 July 2030, 09:00 to 09:30")).toBeVisible();
  expect(screen.getByText("Europe/Berlin (UTC+2)")).toBeVisible();
});
