// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ComposerErrorAlert } from "./ComposerErrorAlert";

afterEach(cleanup);

it("uses the destructive Alert and keeps its dismiss button", () => {
  const onDismiss = vi.fn();
  render(<ComposerErrorAlert error="Could not send" onDismiss={onDismiss} />);
  const alert = screen.getByRole("alert");
  expect(alert).toHaveClass("border-destructive/50", "dark:border-destructive", "flex");
  expect(alert).toHaveTextContent("Could not send");
  fireEvent.click(screen.getByRole("button", { name: "Dismiss error" }));
  expect(onDismiss).toHaveBeenCalledTimes(1);
});
