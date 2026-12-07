import { expect, it } from "vitest";
import { resolveInitialBoardView } from "./initialBoardView";
import type { SavedFilterView } from "./savedFilterView";

const OWNER = "22222222-2222-4222-8222-222222222222";

const builtinView: SavedFilterView = {
  id: "builtin:deal:my-open",
  name: "My open deals",
  favorite: false,
  isShared: false,
  isOwn: false,
  definition: { conditions: [{ field: "ownerId", op: "eq", value: "me" }] },
};

function pref(savedFilterId: string) {
  return {
    ownerId: OWNER,
    sortKey: "value" as const,
    sortDir: "desc" as const,
    savedFilterId,
    conditions: null,
  };
}

it("resolves a stored built-in id through the loaded filters", async () => {
  const view = await resolveInitialBoardView({ boardView: pref(builtinView.id) }, () =>
    Promise.resolve([builtinView]),
  );
  expect(view.savedFilter).toEqual(builtinView);
});

it("drops an unknown built-in id but keeps the stored owner and sort", async () => {
  const view = await resolveInitialBoardView({ boardView: pref("builtin:deal:removed") }, () =>
    Promise.resolve([builtinView]),
  );
  expect(view).toMatchObject({
    ownerId: OWNER,
    sortKey: "value",
    sortDir: "desc",
    savedFilter: null,
  });
});
