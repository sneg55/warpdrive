import { describe, expect, it } from "vitest";
import { appliedDefinitionOrNull } from "./boardView";

describe("appliedDefinitionOrNull", () => {
  it("keeps a rotting-only definition, which still narrows the deals", () => {
    const def = { combinator: "and" as const, conditions: [], rotting: true };
    expect(appliedDefinitionOrNull(def)).toEqual(def);
  });

  it("keeps a definition with conditions", () => {
    const def = {
      combinator: "and" as const,
      conditions: [{ field: "status" as const, op: "eq" as const, value: "open" }],
    };
    expect(appliedDefinitionOrNull(def)).toEqual(def);
  });

  it("drops a definition with no conditions and no rotting flag", () => {
    expect(appliedDefinitionOrNull({ combinator: "and", conditions: [] })).toBeNull();
  });
});
