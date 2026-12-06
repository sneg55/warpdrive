import { describe, expect, it } from "vitest";
import type { CustomFieldType } from "@/constants/customFieldTypes";
import type { CustomFieldDef } from "@/types/customFields";
import { validateMappedRow } from "./mapRow";

function def(type: CustomFieldType, key: string, labels: string[] = []): CustomFieldDef {
  return {
    id: `def-${key}`,
    targetEntity: "person",
    type,
    name: key,
    key,
    options: labels.map((label, i) => ({ id: `${key}-opt-${i}`, label })),
    isRequired: false,
    isImportant: false,
    showInAddForm: false,
    order: 0,
    archivedAt: null,
  };
}

function validatePerson(customFields: Record<string, unknown>, defs: CustomFieldDef[]) {
  return validateMappedRow("person", { primary: { name: "Jane", customFields } }, defs);
}

function customFieldsOf(result: ReturnType<typeof validatePerson>): Record<string, unknown> {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value.primary.customFields as Record<string, unknown>;
}

describe("custom-field cells from a CSV", () => {
  it("stores a numeric cell as a number", () => {
    const r = validatePerson({ score: " 42.5 " }, [def("numeric", "score")]);
    expect(customFieldsOf(r)).toEqual({ score: 42.5 });
  });

  it("stores a monetary cell as a number", () => {
    const r = validatePerson({ budget: "1200.50" }, [def("monetary", "budget")]);
    expect(customFieldsOf(r)).toEqual({ budget: 1200.5 });
  });

  it("rejects a numeric cell that is not a number", () => {
    const r = validatePerson({ score: "lots" }, [def("numeric", "score")]);
    expect(r.ok).toBe(false);
  });

  it("stores a single-option cell as the id of the option whose label matches, ignoring case", () => {
    const r = validatePerson({ tier: " gold " }, [
      def("single_option", "tier", ["Silver", "Gold"]),
    ]);
    expect(customFieldsOf(r)).toEqual({ tier: "tier-opt-1" });
  });

  it("rejects a single-option cell that matches no option", () => {
    const r = validatePerson({ tier: "Bronze" }, [def("single_option", "tier", ["Gold"])]);
    expect(r.ok).toBe(false);
  });

  it("splits a multi-option cell on commas and stores the matching option ids", () => {
    const r = validatePerson({ tags: "VIP, Partner,," }, [
      def("multi_option", "tags", ["Partner", "VIP"]),
    ]);
    expect(customFieldsOf(r)).toEqual({ tags: ["tags-opt-1", "tags-opt-0"] });
  });

  it("rejects a multi-option cell when any part matches no option", () => {
    const r = validatePerson({ tags: "VIP, Unknown" }, [def("multi_option", "tags", ["VIP"])]);
    expect(r.ok).toBe(false);
  });

  it("stores a date-time cell as the date the importer reads from it", () => {
    const r = validatePerson({ met: "2026-03-04 14:30" }, [def("date", "met")]);
    expect(customFieldsOf(r)).toEqual({ met: "2026-03-04" });
  });

  it("stores an ISO timestamp cell as its UTC date", () => {
    const r = validatePerson({ met: "2026-03-04T23:15:00Z" }, [def("date", "met")]);
    expect(customFieldsOf(r)).toEqual({ met: "2026-03-04" });
  });

  it("rejects a date cell the importer cannot read", () => {
    const r = validatePerson({ met: "someday" }, [def("date", "met")]);
    expect(r.ok).toBe(false);
  });

  it("prefers the option whose label matches exactly over a case-insensitive one", () => {
    const r = validatePerson({ region: "us" }, [def("single_option", "region", ["US", "us"])]);
    expect(customFieldsOf(r)).toEqual({ region: "region-opt-1" });
  });

  it("rejects a cell that matches several options only when case is ignored", () => {
    const r = validatePerson({ region: "Us" }, [def("single_option", "region", ["US", "us"])]);
    expect(r.ok).toBe(false);
  });

  it("stores a multi-option selection once even when the cell names it twice", () => {
    const r = validatePerson({ tags: "VIP, vip" }, [def("multi_option", "tags", ["VIP"])]);
    expect(customFieldsOf(r)).toEqual({ tags: ["tags-opt-0"] });
  });
});
