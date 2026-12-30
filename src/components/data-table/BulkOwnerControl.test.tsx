// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { BulkOwnerControl } from "./BulkOwnerControl";

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
});
afterEach(cleanup);

describe("BulkOwnerControl from the keyboard", () => {
  it("keeps the confirmation open after Enter and returns focus on Escape", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn(async () => {});
    render(
      <BulkOwnerControl
        count={2}
        users={[{ id: "u1", name: "Ada" }]}
        title={(count, name) => `Give ${count} to ${name}?`}
        description="Only the owner changes."
        onConfirm={onConfirm}
      />,
    );
    screen.getByRole("combobox", { name: "Change owner" }).focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("option", { name: "Ada" })).toHaveFocus();
    await user.keyboard("{Enter}");

    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Change owner" })).toHaveFocus(),
    );
  });
});
