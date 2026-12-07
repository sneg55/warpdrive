import { expect, it } from "vitest";
import { uiSchema } from "./preferencesSchema";

const OWNER = "22222222-2222-4222-8222-222222222222";

function stored(savedFilterId: string) {
  return { ownerId: OWNER, sortKey: "title", sortDir: "desc", savedFilterId };
}

it("keeps a stored board view whose saved filter id is a built-in id", () => {
  const ui = uiSchema.parse({ boardView: stored("builtin:deal:my-open") });
  expect(ui.boardView?.savedFilterId).toBe("builtin:deal:my-open");
});

it("keeps owner, sort and the id when the built-in id no longer exists", () => {
  const ui = uiSchema.parse({ boardView: stored("builtin:deal:renamed-away") });
  expect(ui.boardView).toMatchObject({
    ownerId: OWNER,
    sortKey: "title",
    sortDir: "desc",
    savedFilterId: "builtin:deal:renamed-away",
  });
});

it("still drops a board view whose saved filter id is neither a uuid nor a built-in id", () => {
  const ui = uiSchema.parse({ boardView: stored("not-a-filter") });
  expect(ui.boardView).toBeUndefined();
});

it("parses the starred built-in filter ids and ignores a malformed value", () => {
  expect(
    uiSchema.parse({ favoriteBuiltinFilters: ["builtin:deal:my-open"] }).favoriteBuiltinFilters,
  ).toEqual(["builtin:deal:my-open"]);
  expect(uiSchema.parse({ favoriteBuiltinFilters: "nope" }).favoriteBuiltinFilters).toBeUndefined();
});
