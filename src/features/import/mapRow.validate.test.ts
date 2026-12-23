import { expect, it } from "vitest";
import { LABEL_NAME_MAX, LABELS_PER_ENTITY_MAX } from "@/features/labels/labelsSchema";
import { validateMappedRow } from "./mapRow";

const PRIMARY_BY_TARGET = {
  person: { name: "Jane", pipedriveId: "p1", customFields: {} },
  organization: { name: "Acme", pipedriveId: "o1", customFields: {} },
  deal: { title: "A deal", pipedriveId: "d1", customFields: {} },
  lead: { title: "A lead", pipedriveId: "l1", customFields: {} },
} as const;

const tooManyLabels = Array.from({ length: LABELS_PER_ENTITY_MAX + 1 }, (_, i) => `l${i}`).join(
  ",",
);

it("rejects a label name over the catalog limit at validation for every labelled target", () => {
  for (const target of ["person", "organization", "deal", "lead"] as const) {
    const result = validateMappedRow(
      target,
      { primary: { ...PRIMARY_BY_TARGET[target], labels: "x".repeat(LABEL_NAME_MAX + 1) } },
      [],
      "pipedrive",
    );
    expect(result.ok, target).toBe(false);
    if (result.ok === false)
      expect(
        result.errors.some((e) => e.field.startsWith("labels")),
        target,
      ).toBe(true);
  }
});

it("rejects more labels than one record may carry at validation for every labelled target", () => {
  for (const target of ["person", "organization", "deal", "lead"] as const) {
    const result = validateMappedRow(
      target,
      { primary: { ...PRIMARY_BY_TARGET[target], labels: tooManyLabels } },
      [],
      "pipedrive",
    );
    expect(result.ok, target).toBe(false);
    if (result.ok === false)
      expect(
        result.errors.some((e) => e.field.startsWith("labels")),
        target,
      ).toBe(true);
  }
});

it("rejects an over-limit label on a related organization group", () => {
  const result = validateMappedRow(
    "deal",
    {
      primary: PRIMARY_BY_TARGET.deal,
      organization: { name: "Acme", labels: "x".repeat(LABEL_NAME_MAX + 1) },
    },
    [],
    "pipedrive",
  );
  expect(result.ok).toBe(false);
  if (result.ok === false)
    expect(result.errors.some((e) => e.field.startsWith("organization.labels"))).toBe(true);
});

it("keeps the firmographics of an organization-target row through validation", () => {
  const result = validateMappedRow(
    "organization",
    {
      primary: {
        name: "New Jersey Transit Corporation",
        domain: "njtransit.com",
        employeeCount: "3431",
        customFields: {},
      },
    },
    [],
  );
  expect(result.ok).toBe(true);
  if (result.ok === true) {
    expect(result.value.primary.domain).toBe("njtransit.com");
    expect(result.value.primary.employeeCount).toBe(3431);
  }
});

it("keeps the address house number and street/road name through validation", () => {
  const result = validateMappedRow(
    "organization",
    {
      primary: {
        name: "New Jersey Transit Corporation",
        address: { houseNumber: "1", street: "Penn Plaza" },
        customFields: {},
      },
    },
    [],
  );
  expect(result.ok).toBe(true);
  if (result.ok === true) {
    expect(result.value.primary.address).toEqual({ houseNumber: "1", street: "Penn Plaza" });
  }
});

it("coerces the address latitude and longitude to numbers through validation", () => {
  const result = validateMappedRow(
    "organization",
    {
      primary: {
        name: "Polaris Labs",
        address: { lat: "52.52", lng: "13.405" },
        customFields: {},
      },
    },
    [],
  );
  expect(result.ok).toBe(true);
  if (result.ok === true) {
    expect(result.value.primary.address).toEqual({ lat: 52.52, lng: 13.405 });
  }
});

it("rejects a non-numeric address latitude at validation", () => {
  const result = validateMappedRow(
    "organization",
    { primary: { name: "Polaris Labs", address: { lat: "north" }, customFields: {} } },
    [],
  );
  expect(result.ok).toBe(false);
  if (result.ok === false) {
    expect(result.errors.some((e) => e.field === "address.lat")).toBe(true);
  }
});

it("omits unmapped organization fields rather than defaulting them to null", () => {
  const result = validateMappedRow(
    "organization",
    { primary: { name: "Chicago Transit Authority", customFields: {} } },
    [],
  );
  expect(result.ok).toBe(true);
  if (result.ok === true) {
    expect(result.value.primary).not.toHaveProperty("domain");
    expect(result.value.primary).not.toHaveProperty("industry");
    expect(result.value.primary).not.toHaveProperty("annualRevenue");
    expect(result.value.primary).not.toHaveProperty("address");
  }
});

it("omits unmapped fields from a related organization group too", () => {
  const result = validateMappedRow(
    "lead",
    { primary: { title: "L", customFields: {} }, organization: { name: "X" } },
    [],
  );
  expect(result.ok).toBe(true);
  if (result.ok === true) {
    expect(result.value.organization).toEqual({ name: "X" });
  }
});

it("rejects a lead source channel that is not an internal key", () => {
  const result = validateMappedRow(
    "lead",
    { primary: { title: "A lead", sourceChannel: "Outbound" } },
    [],
  );
  expect(result.ok).toBe(false);
  if (result.ok === false) {
    expect(result.errors.some((e) => e.field === "sourceChannel")).toBe(true);
  }
});

it("rejects a malformed email in a related person group", () => {
  const result = validateMappedRow(
    "deal",
    {
      primary: { title: "A deal", customFields: {} },
      person: { name: "Jane", emails: [{ label: "work", value: "not-an-email", primary: true }] },
    },
    [],
  );
  expect(result.ok).toBe(false);
  if (result.ok === false) {
    expect(result.errors.some((e) => e.field.startsWith("person."))).toBe(true);
  }
});

it("rejects a note body over the 50k limit", () => {
  const result = validateMappedRow(
    "lead",
    { primary: { title: "A lead" }, note: { body: "x".repeat(50_001) } },
    [],
  );
  expect(result.ok).toBe(false);
  if (result.ok === false)
    expect(result.errors.some((e) => e.field.startsWith("note."))).toBe(true);
});

it.each([
  ["00:15", 15],
  ["00:10", 10],
  ["00:05", 5],
  ["01:30", 90],
  ["1:30", 90],
  ["30", 30],
])("accepts an activity duration of %s as %i minutes", (raw, minutes) => {
  const result = validateMappedRow(
    "activity",
    { primary: { subject: "Call", durationMinutes: raw, customFields: {} } },
    [],
  );
  expect(result.ok, raw).toBe(true);
  if (result.ok === true) expect(result.value.primary.durationMinutes).toBe(minutes);
});

it("leaves an activity duration without a value null", () => {
  const result = validateMappedRow(
    "activity",
    { primary: { subject: "Call", customFields: {} } },
    [],
  );
  expect(result.ok).toBe(true);
  if (result.ok === true) expect(result.value.primary.durationMinutes).toBeNull();
});

it("rejects a zero or unparseable activity duration", () => {
  for (const raw of ["00:00", "0", "abc", "1:60", "1:00:00"]) {
    const result = validateMappedRow(
      "activity",
      { primary: { subject: "Call", durationMinutes: raw, customFields: {} } },
      [],
    );
    expect(result.ok, raw).toBe(false);
    if (result.ok === false)
      expect(
        result.errors.some((e) => e.field === "durationMinutes"),
        raw,
      ).toBe(true);
  }
});

it("rejects organization numbers the database cannot store, naming the column and the limit", () => {
  const result = validateMappedRow(
    "organization",
    {
      primary: {
        name: "Acme",
        employeeCount: "2147483648",
        annualRevenue: "1000000000000",
        customFields: {},
      },
    },
    [],
  );
  expect(result.ok).toBe(false);
  if (result.ok === false) {
    expect(result.errors).toEqual([
      { field: "employeeCount", message: "must be at most 2147483647" },
      {
        field: "annualRevenue",
        message: "must be a plain number up to 999999999999.99, with at most 2 decimals",
      },
    ]);
  }
});
