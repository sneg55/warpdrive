// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LeadMoreMenu } from "./LeadMoreMenu";

afterEach(cleanup);

describe("LeadMoreMenu", () => {
  it("opens from the keyboard, focuses the first item and returns focus on Escape", async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    render(<LeadMoreMenu onDelete={onDelete} />);
    const trigger = screen.getByRole("button", { name: "More lead actions" });
    trigger.focus();

    await user.keyboard("{Enter}");
    expect(screen.getByRole("menu")).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Delete lead" })).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("asks before deleting the lead", async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    render(<LeadMoreMenu onDelete={onDelete} />);
    await user.click(screen.getByRole("button", { name: "More lead actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete lead" }));
    expect(screen.getByRole("alertdialog")).toHaveAccessibleName("Delete this lead?");
    expect(onDelete).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });
});
