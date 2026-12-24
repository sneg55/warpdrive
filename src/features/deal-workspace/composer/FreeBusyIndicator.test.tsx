// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { FreeBusyIndicator } from "./FreeBusyIndicator";

afterEach(() => {
  cleanup();
});

it("FreeBusyIndicator shows a busy signal when busy and free otherwise", () => {
  const { rerender } = render(<FreeBusyIndicator busy={true} />);
  expect(screen.getByText(/busy/i)).toBeInTheDocument();
  rerender(<FreeBusyIndicator busy={false} />);
  expect(screen.getByText(/free/i)).toBeInTheDocument();
});
