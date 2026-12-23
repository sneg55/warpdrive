import { describe, expect, it } from "vitest";
import type { CustomFieldDef } from "@/types/customFields";
import { eligibleFields } from "./eligibleFields";
import { suggestColumns } from "./suggestColumns";
import type { ImportTarget } from "./wizardState";

function suggest(headers: string[], target: ImportTarget = "person", defs: CustomFieldDef[] = []) {
  return suggestColumns(headers, target, "csv", eligibleFields(target, "csv"), defs);
}

const phoneNumberField: CustomFieldDef = {
  id: "phone_number",
  targetEntity: "person",
  type: "text",
  name: "Phone number",
  key: "phone_number",
  options: [],
  isRequired: false,
  isImportant: false,
  showInAddForm: false,
  order: 0,
  archivedAt: null,
};

describe("suggestColumns for plain email and phone headers in a CSV", () => {
  it.each([
    "Email",
    "E-mail",
    "email address",
    "E-mail Address",
  ])("maps %s to the work email", (h) => {
    expect(suggest([h])[h]).toMatchObject({ entity: "person", field: "emails.work" });
  });

  it.each(["Phone", "Phone Number"])("maps %s to the work phone", (h) => {
    expect(suggest([h])[h]).toMatchObject({ entity: "person", field: "phones.work" });
  });

  it("gives the work email to the exact label when both columns are present", () => {
    const out = suggest(["Email", "Email: Work"]);
    expect(out["Email: Work"]).toMatchObject({ field: "emails.work" });
    expect(out.Email).toMatchObject({ field: "" });
  });

  it("prefers a custom field with the same name", () => {
    const out = suggest(["Phone number"], "person", [phoneNumberField]);
    expect(out["Phone number"]).toMatchObject({ isCustom: true, key: "phone_number" });
  });

  it("leaves a plain email column unmapped when the rows are leads, which need a person name", () => {
    expect(suggest(["Email"], "lead").Email).toMatchObject({ field: "" });
  });
});
