// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FilterDefinition } from "@/features/saved-filters/schemas";

beforeAll(() => {
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
});

const savedFiltersData = vi.fn<() => unknown[]>(() => []);
const invalidate = vi.fn();
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    useUtils: () => ({ deal: { savedFilters: { invalidate } } }),
    deal: {
      savedFilters: {
        useQuery: () => ({ data: savedFiltersData(), isFetching: false, isStale: false }),
      },
    },
    labels: {
      listByTarget: { useQuery: () => ({ data: [] }) },
      appliedNames: { useQuery: () => ({ data: [] }) },
    },
  },
}));
vi.mock("@/components/shell/ActionErrorProvider", () => ({ useActionError: () => vi.fn() }));
const createSavedFilterAction = vi.fn<(...a: unknown[]) => Promise<unknown>>();
const updateSavedFilterAction = vi.fn<(...a: unknown[]) => Promise<unknown>>();
const toggleFavoriteAction = vi.fn<(...a: unknown[]) => Promise<unknown>>();
const toggleBuiltinFavoriteAction = vi.fn<(...a: unknown[]) => Promise<unknown>>();
vi.mock("@/features/saved-filters/serverActions", () => ({
  createSavedFilterAction: (...a: unknown[]) => createSavedFilterAction(...a),
  updateSavedFilterAction: (...a: unknown[]) => updateSavedFilterAction(...a),
  toggleFavoriteAction: (...a: unknown[]) => toggleFavoriteAction(...a),
  toggleBuiltinFavoriteAction: (...a: unknown[]) => toggleBuiltinFavoriteAction(...a),
  removeSavedFilterAction: vi.fn(),
}));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));

import { BoardFilterControl } from "./BoardFilterControl";

afterEach(() => {
  cleanup();
  savedFiltersData.mockReturnValue([]);
});

beforeEach(() => {
  vi.clearAllMocks();
  createSavedFilterAction.mockResolvedValue({ ok: true, value: { id: "new-1" } });
  toggleBuiltinFavoriteAction.mockResolvedValue({ ok: true, value: undefined });
});

function builtinRow(id: string, name: string, definition: FilterDefinition) {
  return {
    id,
    name,
    favorite: false,
    isShared: false,
    isOwn: false,
    builtin: true,
    definition,
  };
}

const ROTTING = builtinRow("builtin:deal:my-rotting", "My rotting deals", {
  combinator: "and",
  conditions: [{ field: "ownerId", op: "eq", value: "me" }],
  rotting: true,
});

function renderControl(selectedFilterId: string | null) {
  return render(
    <BoardFilterControl
      owners={[{ ownerId: "u1", name: "Ada King" }]}
      selectedOwnerId={null}
      onSelectOwner={() => {}}
      selectedFilterId={selectedFilterId}
      onSelectFilter={() => {}}
    />,
  );
}

describe("BoardFilterControl with built-in filters", () => {
  it("stars a built-in through its own action", async () => {
    savedFiltersData.mockReturnValue([ROTTING]);
    const user = userEvent.setup();
    renderControl(null);
    await user.click(screen.getByRole("button", { name: /^Filter/ }));
    await user.click(screen.getByRole("menuitem", { name: "Favorite filter" }));

    expect(toggleBuiltinFavoriteAction).toHaveBeenCalledWith("builtin:deal:my-rotting", "csrf");
    expect(toggleFavoriteAction).not.toHaveBeenCalled();
  });

  it("opens the selected built-in as a prefilled new filter, never an edit", async () => {
    savedFiltersData.mockReturnValue([ROTTING]);
    const user = userEvent.setup();
    renderControl(ROTTING.id);
    await user.click(screen.getByRole("button", { name: /^Filter/ }));
    await user.click(screen.getByRole("menuitem", { name: /Create new filter/ }));

    expect(screen.getByRole("dialog")).toHaveTextContent("Create new filter");
    expect(screen.getByLabelText("Condition 1 value")).toHaveTextContent("Me");
  });

  it("saves a copy of My rotting deals keeping me and rotting", async () => {
    savedFiltersData.mockReturnValue([ROTTING]);
    const user = userEvent.setup();
    renderControl(ROTTING.id);
    await user.click(screen.getByRole("button", { name: /^Filter/ }));
    await user.click(screen.getByRole("menuitem", { name: /Create new filter/ }));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(updateSavedFilterAction).not.toHaveBeenCalled();
    expect(createSavedFilterAction).toHaveBeenCalledWith(
      expect.objectContaining({
        targetEntity: "deal",
        definition: {
          combinator: "and",
          conditions: [{ field: "ownerId", op: "eq", value: "me" }],
          rotting: true,
        },
      }),
      "csrf",
    );
  });
});
