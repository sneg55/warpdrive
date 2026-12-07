// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { BoardFilterMenu } from "./BoardFilterMenu";
import type { SavedFilterView } from "./savedFilterView";

beforeAll(() => {
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
});

afterEach(cleanup);

const builtin: SavedFilterView = {
  id: "builtin:deal:my-open",
  name: "My open deals",
  favorite: false,
  isShared: false,
  isOwn: false,
  builtin: true,
  definition: { conditions: [{ field: "ownerId", op: "eq", value: "me" }] },
};

const own: SavedFilterView = {
  id: "f1",
  name: "Big deals",
  favorite: false,
  isShared: false,
  isOwn: true,
  builtin: false,
  definition: { conditions: [] },
};

async function openMenu(props: Partial<React.ComponentProps<typeof BoardFilterMenu>> = {}) {
  const user = userEvent.setup();
  render(<BoardFilterMenu {...props} />);
  await user.click(screen.getByRole("button", { name: /^Filter/ }));
  return user;
}

describe("BoardFilterMenu built-in filters", () => {
  it("shows a Default filters group after All open deals and before own filters", async () => {
    await openMenu({ savedFilters: [own, builtin] });
    expect(screen.getByText("Default filters")).toBeInTheDocument();
    const names = screen.getAllByRole("menuitem").map((i) => i.textContent);
    expect(names[0]).toBe("All open deals");
    expect(names.indexOf("My open deals")).toBeLessThan(names.indexOf("Big deals"));
  });

  it("offers a star but no delete on a built-in", async () => {
    await openMenu({ savedFilters: [builtin], onDeleteFilter: vi.fn(), onToggleFavorite: vi.fn() });
    expect(screen.getByRole("menuitem", { name: "Favorite filter" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Delete My open deals" })).toBeNull();
  });

  it("reports the star click with the built-in id", async () => {
    const onToggleFavorite = vi.fn();
    const user = await openMenu({ savedFilters: [builtin], onToggleFavorite });
    await user.click(screen.getByRole("menuitem", { name: "Favorite filter" }));
    expect(onToggleFavorite).toHaveBeenCalledWith("builtin:deal:my-open");
  });

  it("drops ad-hoc conditions and keeps the owner when a built-in is picked", async () => {
    const onSelectFilter = vi.fn();
    const onClearConditions = vi.fn();
    const onClearOwner = vi.fn();
    const user = await openMenu({
      savedFilters: [builtin],
      onSelectFilter,
      onClearConditions,
      onClearOwner,
    });
    await user.click(screen.getByRole("menuitem", { name: "My open deals" }));
    expect(onClearConditions).toHaveBeenCalledTimes(1);
    expect(onSelectFilter).toHaveBeenCalledWith(builtin);
    expect(onClearOwner).not.toHaveBeenCalled();
  });

  it("scrolls the filter list vertically only, though the group separator has negative margins", async () => {
    await openMenu({ savedFilters: [builtin, own] });
    const list = screen.getByRole("menuitem", { name: "Big deals" }).closest(".overflow-y-auto");
    expect(list).not.toBeNull();
    expect(list).toHaveClass("overflow-x-hidden");
  });

  it("offers Create new filter, not a fork, while a built-in is selected", async () => {
    await openMenu({
      savedFilters: [builtin],
      selectedFilterId: builtin.id,
      onCreateFilter: vi.fn(),
    });
    expect(screen.getByRole("menuitem", { name: /Create new filter/ })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /Save as a new filter/ })).toBeNull();
  });
});
