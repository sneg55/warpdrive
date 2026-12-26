import { describe, expect, it } from "vitest";
import { mayChangeSomeDealOwner } from "./mayChangeSomeDealOwner";

describe("mayChangeSomeDealOwner", () => {
  it.each([
    "deal.changeOwner_own",
    "deal.changeOwner_team",
    "deal.changeOwner_any",
  ])("is true for a regular user with %s", (flag) => {
    expect(mayChangeSomeDealOwner({ type: "regular", flags: new Set([flag]) })).toBe(true);
  });

  it("is true for an admin without flags", () => {
    expect(mayChangeSomeDealOwner({ type: "admin", flags: new Set() })).toBe(true);
  });

  it("is false for a regular user who may only edit and move deals", () => {
    const flags = new Set(["deal.edit_any", "bulk.edit"]);
    expect(mayChangeSomeDealOwner({ type: "regular", flags })).toBe(false);
  });
});
