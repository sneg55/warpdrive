import { expect, it } from "vitest";
import { prefillOptionLabels } from "./fieldOptionsPrefill";

it("offers each distinct column value as a single-option label, commas kept", () => {
  expect(prefillOptionLabels(["Gold", "Acme, Inc", "Gold"], "single_option", 10)).toEqual([
    "Gold",
    "Acme, Inc",
  ]);
});

it("splits multi-option values the way the importer splits a multi-option cell", () => {
  expect(prefillOptionLabels(["VIP, Partner", "Partner,Lead", " "], "multi_option", 10)).toEqual([
    "VIP",
    "Partner",
    "Lead",
  ]);
});

it("stops at the limit", () => {
  expect(prefillOptionLabels(["a,b,c", "d"], "multi_option", 2)).toEqual(["a", "b"]);
});

it("offers nothing for a type without options", () => {
  expect(prefillOptionLabels(["Gold"], "text", 10)).toEqual([]);
});
