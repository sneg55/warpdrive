// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { ArchivedBadge } from "./ArchivedBadge";

afterEach(cleanup);

it("says Archived in the amber attention colours", () => {
  render(<ArchivedBadge />);
  const badge = screen.getByText("Archived");
  expect(badge.className).toContain("bg-attention");
  expect(badge.className).toContain("text-attention-foreground");
});

it("does not look like the Lost state", () => {
  render(<ArchivedBadge />);
  expect(screen.getByText("Archived").className).not.toContain("destructive");
});

it("keeps the caller's layout classes", () => {
  render(<ArchivedBadge className="mt-1" />);
  expect(screen.getByText("Archived").className).toContain("mt-1");
});
