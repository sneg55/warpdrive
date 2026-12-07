// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SavedViewDefinition } from "./savedView";

const listData = vi.fn<() => unknown[]>(() => []);
const invalidate = vi.fn();
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    useUtils: () => ({ savedFilters: { listByTarget: { invalidate } } }),
    savedFilters: { listByTarget: { useQuery: () => ({ data: listData() }) } },
  },
}));
const createSavedFilterAction = vi.fn();
const toggleFavoriteAction = vi.fn();
const toggleBuiltinFavoriteAction = vi.fn();
vi.mock("./serverActions", () => ({
  createSavedFilterAction: (...a: unknown[]) => createSavedFilterAction(...a),
  toggleFavoriteAction: (...a: unknown[]) => toggleFavoriteAction(...a),
  toggleBuiltinFavoriteAction: (...a: unknown[]) => toggleBuiltinFavoriteAction(...a),
  removeSavedFilterAction: vi.fn(() => Promise.resolve({ ok: true, value: undefined })),
}));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));

import { SavedViewControl } from "./SavedViewControl";

afterEach(() => {
  cleanup();
  listData.mockReturnValue([]);
  createSavedFilterAction.mockReset();
  toggleFavoriteAction.mockReset();
  toggleBuiltinFavoriteAction.mockReset();
});

const ME_DEFINITION: SavedViewDefinition = {
  combinator: "and",
  conditions: [{ field: "ownerId", op: "eq", value: "me" }],
};

const BUILTIN = {
  id: "builtin:person:my-people",
  name: "My people",
  favorite: false,
  isShared: false,
  isOwn: false,
  builtin: true,
  definition: ME_DEFINITION,
};

const OWN = {
  id: "v1",
  name: "Acme people",
  favorite: false,
  isShared: false,
  isOwn: true,
  builtin: false,
  definition: { combinator: "and", conditions: [] },
};

function renderControl(selectedViewId: string | null = null) {
  const onSelectView = vi.fn();
  render(
    <SavedViewControl
      targetEntity="person"
      allLabel="All people"
      currentDefinition={selectedViewId === null ? null : ME_DEFINITION}
      selectedViewId={selectedViewId}
      onSelectView={onSelectView}
    />,
  );
  return onSelectView;
}

async function openMenu(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.click(screen.getByRole("button", { name: "Saved views" }));
}

describe("SavedViewControl with built-in filters", () => {
  it("shows a Default filters group above the user's own views", async () => {
    listData.mockReturnValue([BUILTIN, OWN]);
    const user = userEvent.setup();
    renderControl();
    await openMenu(user);

    expect(screen.getByText("Default filters")).toBeInTheDocument();
    const names = screen.getAllByRole("menuitem").map((i) => i.textContent);
    expect(names.indexOf("My people")).toBeLessThan(names.indexOf("Acme people"));
    expect(names[0]).toBe("All people");
  });

  it("offers a star but no delete on a built-in", async () => {
    listData.mockReturnValue([BUILTIN]);
    const user = userEvent.setup();
    renderControl();
    await openMenu(user);

    expect(screen.getByRole("menuitem", { name: "Favorite view" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Delete My people" })).not.toBeInTheDocument();
  });

  it("stars a built-in through its own action, not the saved-row one", async () => {
    toggleBuiltinFavoriteAction.mockResolvedValue({ ok: true, value: undefined });
    listData.mockReturnValue([BUILTIN]);
    const user = userEvent.setup();
    renderControl();
    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: "Favorite view" }));

    expect(toggleBuiltinFavoriteAction).toHaveBeenCalledWith("builtin:person:my-people", "csrf");
    expect(toggleFavoriteAction).not.toHaveBeenCalled();
  });

  it("sorts a starred built-in above the other built-ins", async () => {
    const second = { ...BUILTIN, id: "builtin:person:no-email", name: "People without an email" };
    listData.mockReturnValue([BUILTIN, { ...second, favorite: true }]);
    const user = userEvent.setup();
    renderControl();
    await openMenu(user);

    const names = screen.getAllByRole("menuitem").map((i) => i.textContent);
    expect(names.indexOf("People without an email")).toBeLessThan(names.indexOf("My people"));
  });

  it("saves a selected built-in as an own filter that keeps me", async () => {
    createSavedFilterAction.mockResolvedValue({ ok: true, value: { id: "new-1" } });
    listData.mockReturnValue([BUILTIN]);
    const user = userEvent.setup();
    renderControl(BUILTIN.id);
    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: /Save current view/ }));
    await user.type(screen.getByLabelText("View name"), "Mine copy");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(createSavedFilterAction).toHaveBeenCalledWith(
      { name: "Mine copy", targetEntity: "person", definition: ME_DEFINITION, isShared: false },
      "csrf",
    );
  });
});
