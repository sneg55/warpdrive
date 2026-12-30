import { afterEach, describe, expect, it, vi } from "vitest";
import { useGermanBrowserLocale } from "@/test/germanBrowser";
import type { CustomFieldDef } from "@/types/customFields";
import { formatCustomFieldDisplay, isCustomFieldValueEmpty } from "./render";

const def = (over: Partial<CustomFieldDef>): CustomFieldDef => ({
  id: "d",
  targetEntity: "deal",
  type: "text",
  name: "F",
  key: "f",
  options: [],
  isRequired: false,
  isImportant: false,
  showInAddForm: false,
  order: 0,
  archivedAt: null,
  ...over,
});

describe("formatCustomFieldDisplay", () => {
  it("renders a single_option as its label, not the id", () => {
    const d = def({ type: "single_option", options: [{ id: "opt_a", label: "SaaS" }] });
    expect(formatCustomFieldDisplay(d, "opt_a", "USD")).toBe("SaaS");
  });
  it("renders multi_option as a joined label list", () => {
    const d = def({
      type: "multi_option",
      options: [
        { id: "a", label: "X" },
        { id: "b", label: "Y" },
      ],
    });
    expect(formatCustomFieldDisplay(d, ["a", "b"], "USD")).toBe("X, Y");
  });
  it('renders a date_range with a "to" separator', () => {
    const d = def({ type: "date_range" });
    expect(formatCustomFieldDisplay(d, { start: "2026-07-01", end: "2026-07-05" }, "USD")).toBe(
      "Jul 1, 2026 to Jul 5, 2026",
    );
  });
  it("renders an empty value as an em-dash-free placeholder", () => {
    expect(formatCustomFieldDisplay(def({}), undefined, "USD")).toBe("(empty)");
  });
});

describe("formatCustomFieldDisplay reference labels", () => {
  const userDef = def({ type: "user", key: "rep" });
  const labels = { user: { u1: "Ada" }, person: {}, org: {} };
  it("shows the name when a label is present", () => {
    expect(formatCustomFieldDisplay(userDef, "u1", "USD", labels)).toBe("Ada");
  });
  it("shows Restricted when the id has no label", () => {
    expect(formatCustomFieldDisplay(userDef, "u2", "USD", labels)).toBe("Restricted");
  });
  it("shows the raw id when no labels are passed", () => {
    expect(formatCustomFieldDisplay(userDef, "u2", "USD")).toBe("u2");
  });
});

describe("isCustomFieldValueEmpty", () => {
  it("is true for undefined, null, an empty string, and an empty array", () => {
    expect(isCustomFieldValueEmpty(undefined)).toBe(true);
    expect(isCustomFieldValueEmpty(null)).toBe(true);
    expect(isCustomFieldValueEmpty("")).toBe(true);
    expect(isCustomFieldValueEmpty([])).toBe(true);
  });

  it("is false for a real value", () => {
    expect(isCustomFieldValueEmpty("SaaS")).toBe(false);
    expect(isCustomFieldValueEmpty(0)).toBe(false);
    expect(isCustomFieldValueEmpty(["a"])).toBe(false);
  });
});

describe("formatCustomFieldDisplay dates and money", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("writes a date as a short month date", () => {
    expect(formatCustomFieldDisplay(def({ type: "date" }), "2027-01-05", "USD")).toBe(
      "Jan 5, 2027",
    );
  });

  it("writes whole money without cents in every browser language", () => {
    useGermanBrowserLocale();
    expect(formatCustomFieldDisplay(def({ type: "monetary" }), 12000, "USD")).toBe("$12,000");
  });

  it("keeps the cents that were entered", () => {
    expect(formatCustomFieldDisplay(def({ type: "monetary" }), 12000.5, "USD")).toBe("$12,000.50");
  });
});
