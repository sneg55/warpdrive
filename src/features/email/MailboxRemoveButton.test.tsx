// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MailboxRemoveButton } from "./MailboxRemoveButton";

afterEach(cleanup);

it("styles the enabled remove action as destructive", () => {
  render(<MailboxRemoveButton connected={false} pending={false} onClick={vi.fn()} />);
  expect(screen.getByRole("button", { name: "Remove mailbox" })).toHaveClass("bg-destructive");
});
