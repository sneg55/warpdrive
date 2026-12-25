import { expect, it } from "vitest";
import { customFieldHeaders } from "./exportHeaders";

it("tells a custom field from a built-in column with the same name", () => {
  expect(customFieldHeaders(["ID", "Status"], ["Budget", "Status", "status"])).toEqual([
    "Budget",
    "Status (custom field)",
    "status (custom field 2)",
  ]);
});

it("numbers custom fields that share a name", () => {
  expect(customFieldHeaders(["ID"], ["Tier", "Tier", "Tier"])).toEqual([
    "Tier",
    "Tier (custom field)",
    "Tier (custom field 2)",
  ]);
});
