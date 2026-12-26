import { describe, expect, it } from "vitest";
import { importWizardHref, parseWizardStart } from "./wizardStart";
import { initialWizardState, wizardReducer } from "./wizardState";

const DEFAULT = { source: "csv", target: "organization" };

describe("parseWizardStart", () => {
  it.each([
    ["pipedrive", "organization"],
    ["pipedrive", "note"],
    ["csv", "deal"],
  ] as const)("opens on %s and %s", (source, target) => {
    expect(parseWizardStart({ source, target })).toEqual({ source, target });
  });

  it.each([
    ["nothing", {}, DEFAULT],
    [
      "an unknown source",
      { source: "hubspot", target: "person" },
      { ...DEFAULT, target: "person" },
    ],
    [
      "an unknown target",
      { source: "pipedrive", target: "invoice" },
      { source: "pipedrive", target: "organization" },
    ],
    ["only a source", { source: "pipedrive" }, { source: "pipedrive", target: "organization" }],
    ["only a target", { target: "lead" }, { source: "csv", target: "lead" }],
    ["a target the source does not offer", { source: "csv", target: "note" }, DEFAULT],
    ["repeated values", { source: ["pipedrive", "csv"], target: ["deal", "lead"] }, DEFAULT],
  ])("falls back for %s", (_name, params, expected) => {
    expect(parseWizardStart(params)).toEqual(expected);
  });

  it("reads back the link a setup row builds", () => {
    const href = importWizardHref({ source: "pipedrive", target: "activity" });
    expect(href).toBe("/settings/import/new?source=pipedrive&target=activity");
  });
});

describe("the wizard's opening choice", () => {
  const start = { source: "pipedrive", target: "deal" } as const;

  it("is what a reset returns to when the wizard was opened from a link", () => {
    const later = wizardReducer(initialWizardState(start), { type: "goto", step: "commit" });
    expect(wizardReducer(later, { type: "reset", start })).toEqual(initialWizardState(start));
    expect(initialWizardState(start)).toMatchObject({ step: "upload", ...start });
  });

  it("stays CSV and Organizations without a link", () => {
    expect(initialWizardState()).toMatchObject(DEFAULT);
  });
});
