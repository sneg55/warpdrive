import { expect, it } from "vitest";
import type { CustomFieldDef } from "@/types/customFields";
import { customFieldText } from "./customFieldText";

const refs = { user: {}, person: {}, org: {} };

const def = (type: CustomFieldDef["type"]): CustomFieldDef => ({
  id: "d",
  targetEntity: "deal",
  type,
  name: "F",
  key: "f",
  options: [],
  isRequired: false,
  isImportant: false,
  showInAddForm: false,
  order: 0,
  archivedAt: null,
});

it("exports a date as stored", () => {
  expect(customFieldText(def("date"), "2027-01-05", refs)).toBe("2027-01-05");
});

it("exports a date range as stored", () => {
  const range = { start: "2027-01-05", end: "2027-02-01" };
  expect(customFieldText(def("date_range"), range, refs)).toBe("2027-01-05 to 2027-02-01");
});
