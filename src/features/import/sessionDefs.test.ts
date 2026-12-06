import { expect, it } from "vitest";
import type { CustomFieldDef } from "@/types/customFields";
import { withSessionDefs } from "./sessionDefs";

function def(key: string, targetEntity: CustomFieldDef["targetEntity"]): CustomFieldDef {
  return {
    id: `id-${key}`,
    targetEntity,
    type: "text",
    name: key,
    key,
    options: [],
    isRequired: false,
    isImportant: false,
    showInAddForm: false,
    order: 0,
    archivedAt: null,
  };
}

it("adds fields created during the import to the target's defs", () => {
  const out = withSessionDefs([def("a", "person")], [def("b", "person")], "person");
  expect(out.map((d) => d.key)).toEqual(["a", "b"]);
});

it("leaves out fields created for another entity", () => {
  const out = withSessionDefs([], [def("b", "deal")], "person");
  expect(out).toEqual([]);
});

it("does not list a created field twice once the page's defs include it", () => {
  const out = withSessionDefs([def("b", "person")], [def("b", "person")], "person");
  expect(out.map((d) => d.key)).toEqual(["b"]);
});
