// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CountBadge } from "./CountBadge";

afterEach(cleanup);

describe("CountBadge", () => {
  it("shows the count in white on a blue pill, in both themes", () => {
    render(<CountBadge>7</CountBadge>);
    const classes = screen.getByText("7").className.split(" ");
    expect(classes).toEqual(expect.arrayContaining(["rounded-full", "bg-blue-600", "text-white"]));
  });

  it("takes the caller's position and accessible name", () => {
    render(
      <CountBadge role="status" aria-label="7 unread" className="ml-auto">
        7
      </CountBadge>,
    );
    expect(screen.getByRole("status", { name: "7 unread" }).className).toContain("ml-auto");
  });
});
