// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useReducer } from "react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { eligibleFields } from "@/features/import/eligibleFields";
import {
  buildColumnMapping,
  initialWizardState,
  wizardReducer,
} from "@/features/import/wizardState";
import type { CustomFieldDef } from "@/types/customFields";
import { MapStep } from "./MapStep";

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
});

afterEach(cleanup);

const DEFS: CustomFieldDef[] = [
  {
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
  },
];

function Harness({ onContinue }: { onContinue: () => void }): React.ReactNode {
  const [state, dispatch] = useReducer(wizardReducer, undefined, () =>
    wizardReducer(wizardReducer(initialWizardState(), { type: "setTarget", target: "person" }), {
      type: "loadFile",
      filename: "c.csv",
      headers: ["Full Name", "Profile"],
      rows: [{ "Full Name": "Jane", Profile: "in/jane" }],
    }),
  );
  return (
    <MapStep state={state} dispatch={dispatch} defs={DEFS} busy={false} onContinue={onContinue} />
  );
}

function chooseSelect(label: string, option: string): void {
  fireEvent.click(screen.getByLabelText(label));
  fireEvent.click(screen.getByRole("option", { name: option }));
}

it("keeps Continue disabled until a column maps to Name", () => {
  render(<Harness onContinue={vi.fn()} />);
  expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
  chooseSelect("Maps to: Full Name", "Person[Name] *");
  expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
});

it("names the owning entity on the collapsed picker of a mapped column", () => {
  render(<Harness onContinue={vi.fn()} />);
  chooseSelect("Maps to: Full Name", "Person[Name] *");
  chooseSelect("Maps to: Profile", "Organization[Name]");
  expect(screen.getByLabelText("Maps to: Full Name")).toHaveTextContent("Person[Name] *");
  expect(screen.getByLabelText("Maps to: Profile")).toHaveTextContent("Organization[Name]");
});

it("offers custom fields from the defs and calls onContinue", () => {
  const onContinue = vi.fn();
  render(<Harness onContinue={onContinue} />);
  fireEvent.click(screen.getByLabelText("Maps to: Profile"));
  expect(screen.getByRole("option", { name: "LinkedIn" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("option", { name: "LinkedIn" }));
  chooseSelect("Maps to: Full Name", "Person[Name] *");
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  expect(onContinue).toHaveBeenCalledOnce();
});

function PreparedHarness(): React.ReactNode {
  const [state, dispatch] = useReducer(wizardReducer, undefined, () =>
    wizardReducer(initialWizardState(), {
      type: "prepared",
      headers: ["agency_name", "state"],
      totalRows: 115,
      previewRows: [
        { agency_name: "New Jersey Transit Corporation", state: "NJ" },
        { agency_name: "Chicago Transit Authority", state: "IL" },
        { agency_name: "Bay Area Rapid Transit", state: "CA" },
      ],
    }),
  );
  return (
    <MapStep state={state} dispatch={dispatch} defs={DEFS} busy={false} onContinue={vi.fn()} />
  );
}

it("shows the first two sample values under each CSV column", () => {
  render(<PreparedHarness />);
  expect(screen.getByText("New Jersey Transit Corporation")).toBeInTheDocument();
  expect(screen.getByText("Chicago Transit Authority")).toBeInTheDocument();
  expect(screen.getByText("NJ")).toBeInTheDocument();
  expect(screen.getByText("IL")).toBeInTheDocument();
  expect(screen.queryByText("Bay Area Rapid Transit")).not.toBeInTheDocument();
  expect(screen.queryByText("CA")).not.toBeInTheDocument();
});

it("shows the detected row count on the map step", () => {
  render(<PreparedHarness />);
  expect(screen.getByText("115 rows detected")).toBeInTheDocument();
});

const LONG_NAME = "Wilim Bohardt ".repeat(24).trim();

function LongValueHarness(): React.ReactNode {
  const [state, dispatch] = useReducer(wizardReducer, undefined, () =>
    wizardReducer(initialWizardState(), {
      type: "prepared",
      headers: ["Name", "Email"],
      totalRows: 2,
      previewRows: [
        { Name: LONG_NAME, Email: "jane@acme.com" },
        { Name: "Jane Roe", Email: "roe@acme.com" },
      ],
    }),
  );
  return (
    <MapStep state={state} dispatch={dispatch} defs={DEFS} busy={false} onContinue={vi.fn()} />
  );
}

it("constrains the CSV column so a long sample value truncates instead of stretching the table", () => {
  render(<LongValueHarness />);
  const cell = screen.getByText(LONG_NAME).closest("td");
  expect(cell).toHaveClass("w-full");
  expect(cell).toHaveClass("max-w-0");
});

function LeadHarness({ onMapping }: { onMapping: (m: unknown) => void }): React.ReactNode {
  const [state, dispatch] = useReducer(wizardReducer, undefined, () => {
    const s = wizardReducer(initialWizardState(), { type: "setTarget", target: "lead" });
    return wizardReducer(s, {
      type: "prepared",
      headers: ["reporter_type", "url"],
      totalRows: 2,
      previewRows: [{ reporter_type: "Full Reporter", url: "njtransit.com" }],
    });
  });
  return (
    <MapStep
      state={state}
      dispatch={dispatch}
      defs={[]}
      busy={false}
      onContinue={() => onMapping(buildColumnMapping(state))}
    />
  );
}

it("maps a column to an Organization field on a lead import", () => {
  const onMapping = vi.fn();
  render(<LeadHarness onMapping={onMapping} />);

  fireEvent.click(screen.getByLabelText("Maps to: url"));
  expect(
    screen.getByRole("option", { name: "Organization[Website / domain]" }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole("option", { name: "Organization[Website / domain]" }));

  chooseSelect("Maps to: reporter_type", "Lead[Title] *");
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));

  expect(onMapping).toHaveBeenCalledWith({
    dedupMode: "skip",
    options: { rowNoteFromUnmapped: false, createMissingStages: false },
    columns: {
      reporter_type: { entity: "lead", field: "title", isCustom: false, key: "" },
      url: { entity: "organization", field: "domain", isCustom: false, key: "" },
    },
  });
});

it("hides the dedup radio on a lead import, where leads always create", () => {
  render(<LeadHarness onMapping={vi.fn()} />);
  expect(screen.queryByText("When a matching contact already exists")).not.toBeInTheDocument();
});

it("records the row-note checkbox in the mapping options", () => {
  const onMapping = vi.fn();
  render(<LeadHarness onMapping={onMapping} />);
  chooseSelect("Maps to: reporter_type", "Lead[Title] *");
  fireEvent.click(screen.getByRole("checkbox", { name: "Add unmapped columns as a note" }));
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  expect(onMapping.mock.calls[0]?.[0]).toMatchObject({
    options: { rowNoteFromUnmapped: true },
  });
});

it("renders a visible label next to the row-note checkbox", () => {
  render(<LeadHarness onMapping={vi.fn()} />);
  const box = screen.getByRole("checkbox", { name: "Add unmapped columns as a note" });
  const visible = screen.getByText("Add unmapped columns as a note");
  expect(visible).toBeInTheDocument();
  expect(visible.tagName).toBe("LABEL");
  expect(visible).toHaveAttribute("for", box.id);
});

function SourceHarness({
  source,
  target,
  onMapping,
}: {
  source: "csv" | "pipedrive";
  target: "deal" | "person" | "note";
  onMapping?: (m: unknown) => void;
}): React.ReactNode {
  const [state, dispatch] = useReducer(wizardReducer, undefined, () => {
    let s = wizardReducer(initialWizardState(), { type: "setSource", source });
    s = wizardReducer(s, { type: "setTarget", target });
    return wizardReducer(s, {
      type: "prepared",
      headers: ["Deal - Title", "Deal - ID"],
      totalRows: 1,
      previewRows: [],
      suggest: { eligible: eligibleFields(target, source), defs: [] },
    });
  });
  return (
    <MapStep
      state={state}
      dispatch={dispatch}
      defs={[]}
      busy={false}
      onContinue={() => onMapping?.(buildColumnMapping(state))}
    />
  );
}

it("shows the stage checkbox, off by default, for a pipedrive deal import", () => {
  render(<SourceHarness source="pipedrive" target="deal" />);
  const box = screen.getByRole("checkbox", { name: "Create missing pipelines and stages" });
  expect(box).not.toBeChecked();
  expect(screen.getByText("Create missing pipelines and stages").tagName).toBe("LABEL");
});

it("records the stage checkbox in the mapping options", () => {
  const onMapping = vi.fn();
  render(<SourceHarness source="pipedrive" target="deal" onMapping={onMapping} />);
  fireEvent.click(screen.getByRole("checkbox", { name: "Create missing pipelines and stages" }));
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  expect(onMapping.mock.calls[0]?.[0]).toMatchObject({ options: { createMissingStages: true } });
});

it("hides the stage checkbox for csv deals and non-deal pipedrive targets", () => {
  const { unmount } = render(<SourceHarness source="csv" target="deal" />);
  expect(screen.queryByText("Create missing pipelines and stages")).not.toBeInTheDocument();
  unmount();
  render(<SourceHarness source="pipedrive" target="person" />);
  expect(screen.queryByText("Create missing pipelines and stages")).not.toBeInTheDocument();
});

it("applies the Pipedrive suggestions and gates Continue on the Pipedrive ID", () => {
  render(<SourceHarness source="pipedrive" target="deal" />);
  expect(screen.getByLabelText("Maps to: Deal - Title")).toHaveTextContent("Deal[Title] *");
  expect(screen.getByLabelText("Maps to: Deal - ID")).toHaveTextContent("Deal[Pipedrive ID] *");
  expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
});

it("keeps Continue disabled without the Pipedrive ID", () => {
  render(<SourceHarness source="pipedrive" target="deal" />);
  chooseSelect("Maps to: Deal - ID", "Do not import");
  expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
});

it("offers only the body for the side note of a pipedrive deal import", () => {
  render(<SourceHarness source="pipedrive" target="deal" />);
  fireEvent.click(screen.getByLabelText("Maps to: Deal - Title"));
  expect(screen.getByRole("option", { name: "Note" })).toBeInTheDocument();
  expect(screen.queryByRole("option", { name: "Note[Created]" })).not.toBeInTheDocument();
  expect(screen.queryByRole("option", { name: "Note[Deal ID]" })).not.toBeInTheDocument();
});

it("greys out a field already mapped to another column", () => {
  render(<SourceHarness source="pipedrive" target="deal" />);
  fireEvent.click(screen.getByLabelText("Maps to: Deal - ID"));
  const title = screen.getByRole("option", { name: "Deal[Title] *" });
  expect(title).toHaveAttribute("data-disabled");
  fireEvent.click(title);
  expect(screen.getByLabelText("Maps to: Deal - ID")).toHaveTextContent("Deal[Pipedrive ID] *");
});

it("keeps a column's own selected field enabled", () => {
  render(<SourceHarness source="pipedrive" target="deal" />);
  fireEvent.click(screen.getByLabelText("Maps to: Deal - Title"));
  const title = screen.getByRole("option", { name: "Deal[Title] *" });
  expect(title).not.toHaveAttribute("data-disabled");
});

it("re-enables a field once its owning column is unmapped", () => {
  render(<Harness onContinue={vi.fn()} />);
  chooseSelect("Maps to: Full Name", "Person[Name] *");
  chooseSelect("Maps to: Profile", "Organization[Name]");
  fireEvent.click(screen.getByLabelText("Maps to: Full Name"));
  expect(screen.getByRole("option", { name: "Organization[Name]" })).toHaveAttribute(
    "data-disabled",
  );
  chooseSelect("Maps to: Profile", "Do not import");
  fireEvent.click(screen.getByLabelText("Maps to: Full Name"));
  expect(screen.getByRole("option", { name: "Organization[Name]" })).not.toHaveAttribute(
    "data-disabled",
  );
});

it("greys out a custom field used by another column", () => {
  render(<Harness onContinue={vi.fn()} />);
  chooseSelect("Maps to: Profile", "LinkedIn");
  fireEvent.click(screen.getByLabelText("Maps to: Full Name"));
  expect(screen.getByRole("option", { name: "LinkedIn" })).toHaveAttribute("data-disabled");
});
