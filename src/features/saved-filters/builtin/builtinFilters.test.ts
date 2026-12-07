import { describe, expect, it } from "vitest";
import { BUILTIN_FILTER_ID_PREFIX } from "@/constants/builtinFilters";
import { SAVED_FILTER_TARGET_ENTITIES, savedFilterDefinitionSchema } from "../schemas";
import { BUILTIN_FILTERS, builtinFiltersFor, findBuiltinFilter, isBuiltinFilterId } from "./index";

describe("built-in filters", () => {
  it("lists the agreed built-ins per entity", () => {
    expect(builtinFiltersFor("deal").map((f) => f.id)).toEqual([
      "builtin:deal:my-open",
      "builtin:deal:my-no-next-activity",
      "builtin:deal:my-overdue-activity",
      "builtin:deal:my-next-activity-today",
      "builtin:deal:my-rotting",
      "builtin:deal:my-closing-this-month",
      "builtin:deal:gone-quiet",
      "builtin:deal:won-this-month",
    ]);
    expect(builtinFiltersFor("lead").map((f) => f.id)).toEqual(["builtin:lead:my-leads"]);
    expect(builtinFiltersFor("person").map((f) => f.id)).toEqual([
      "builtin:person:my-people",
      "builtin:person:no-email",
    ]);
    expect(builtinFiltersFor("organization").map((f) => f.id)).toEqual([
      "builtin:organization:my-organizations",
    ]);
  });

  it("gives every built-in a unique id with the prefix, its entity, and a name", () => {
    const ids = BUILTIN_FILTERS.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const f of BUILTIN_FILTERS) {
      expect(f.id.startsWith(`${BUILTIN_FILTER_ID_PREFIX}${f.targetEntity}:`)).toBe(true);
      expect(f.name.length).toBeGreaterThan(0);
    }
  });

  it.each(
    SAVED_FILTER_TARGET_ENTITIES,
  )("every %s built-in passes the saved-filter schema", (entity) => {
    for (const f of builtinFiltersFor(entity)) {
      const parsed = savedFilterDefinitionSchema(entity).safeParse(f.definition);
      expect(parsed.success, f.id).toBe(true);
    }
  });

  it("marks the rotting built-in", () => {
    expect(findBuiltinFilter("builtin:deal:my-rotting")?.definition).toMatchObject({
      rotting: true,
    });
  });

  it("recognises built-in ids and rejects other strings", () => {
    expect(isBuiltinFilterId("builtin:deal:my-open")).toBe(true);
    expect(isBuiltinFilterId("11111111-1111-4111-8111-111111111111")).toBe(false);
    expect(findBuiltinFilter("builtin:deal:nope")).toBeUndefined();
  });
});
