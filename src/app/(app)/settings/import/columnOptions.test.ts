import { expect, it } from "vitest";
import type { SelectOption } from "@/components/ui/Select";
import type { ColumnChoice } from "@/features/import/wizardState";
import type { CustomFieldDef } from "@/types/customFields";
import {
  buildColumnOptions,
  CREATE_FIELD_SELECT_VALUE,
  optionsForColumn,
  UNMAPPED_SELECT_VALUE,
  withCreateFieldOption,
} from "./columnOptions";

const PROFILE_FIELD: CustomFieldDef = {
  id: "cf1",
  targetEntity: "person",
  type: "text",
  name: "LinkedIn",
  key: "linkedin",
  options: [],
  isRequired: false,
  isImportant: false,
  showInAddForm: false,
  order: 0,
  archivedAt: null,
};

const unmappedChoice: ColumnChoice = { entity: "person", field: "", isCustom: false, key: "" };
const personChoice = (field: string): ColumnChoice => ({
  entity: "person",
  field,
  isCustom: false,
  key: "",
});
const customChoice = (key: string): ColumnChoice => ({
  entity: "person",
  field: "",
  isCustom: true,
  key,
});

function disabledFor(options: SelectOption[], wanted: string): boolean | undefined {
  return options.find((o) => o.value === wanted)?.disabled;
}

it("greys out a standard field already mapped to another column", () => {
  const options = buildColumnOptions("person", []);
  const columns = { "Full Name": personChoice("name"), Profile: unmappedChoice };

  expect(disabledFor(optionsForColumn(options, columns, "Profile"), "s:person:name")).toBe(true);
  expect(disabledFor(optionsForColumn(options, columns, "Full Name"), "s:person:name")).toBe(false);
  expect(disabledFor(options, "s:person:name")).toBeUndefined();
});

it("greys out a custom field already mapped to another column", () => {
  const options = buildColumnOptions("person", [PROFILE_FIELD]);
  const columns = { Profile: customChoice("linkedin"), "Full Name": unmappedChoice };

  expect(disabledFor(optionsForColumn(options, columns, "Full Name"), "c:linkedin")).toBe(true);
  expect(disabledFor(optionsForColumn(options, columns, "Profile"), "c:linkedin")).toBe(false);
});

it("never greys out the Do not import option", () => {
  const options = buildColumnOptions("person", [PROFILE_FIELD]);
  const columns = { "Full Name": personChoice("name"), Profile: customChoice("linkedin") };

  const out = optionsForColumn(options, columns, "Other");
  expect(disabledFor(out, UNMAPPED_SELECT_VALUE)).toBe(false);
});

it("keeps a duplicate field selectable in each column that owns it", () => {
  const options = buildColumnOptions("person", []);
  const columns = { A: personChoice("name"), B: personChoice("name") };

  expect(disabledFor(optionsForColumn(options, columns, "A"), "s:person:name")).toBe(false);
  expect(disabledFor(optionsForColumn(options, columns, "B"), "s:person:name")).toBe(false);
});

it("disables nothing when no column maps a field", () => {
  const options = buildColumnOptions("person", [PROFILE_FIELD]);
  const out = optionsForColumn(options, {}, "Anything");

  for (const option of out) expect(option.disabled ?? false).toBe(false);
});

it("ends the list with Create new field under Custom fields when the user may create fields", () => {
  const out = withCreateFieldOption(buildColumnOptions("person", [PROFILE_FIELD]), "person", true);
  expect(out.at(-1)).toEqual({
    value: CREATE_FIELD_SELECT_VALUE,
    label: "Create new field\u2026",
    group: "Custom fields",
  });
});

it("offers Create new field only to users who may create fields, and never for notes", () => {
  const options = buildColumnOptions("person", []);
  expect(withCreateFieldOption(options, "person", false)).toEqual(options);
  expect(withCreateFieldOption(buildColumnOptions("note", []), "note", true)).toEqual(
    buildColumnOptions("note", []),
  );
});

it("never greys out Create new field, even when every field is taken", () => {
  const columns = { A: customChoice("linkedin"), B: personChoice("name") };
  const out = withCreateFieldOption(
    optionsForColumn(buildColumnOptions("person", [PROFILE_FIELD]), columns, "C"),
    "person",
    true,
  );
  expect(disabledFor(out, CREATE_FIELD_SELECT_VALUE)).toBeUndefined();
});
