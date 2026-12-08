// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useReducer, useState } from "react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { initialWizardState, wizardReducer } from "@/features/import/wizardState";
import type { CustomFieldDef } from "@/types/customFields";
import { MapStep } from "./MapStep";

const net = vi.hoisted(() => ({ createDefAction: vi.fn() }));

vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("@/features/custom-fields/actions", () => ({ createDefAction: net.createDefAction }));
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    import: {
      columnValues: {
        useQuery: () => ({
          data: { values: ["Gold"], truncated: false },
          isError: false,
          isLoading: false,
        }),
      },
    },
  },
}));

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const CREATE = "Create new field…";

function def(key: string, name: string): CustomFieldDef {
  return {
    id: `id-${key}`,
    targetEntity: "person",
    type: "text",
    name,
    key,
    options: [],
    isRequired: false,
    isImportant: false,
    showInAddForm: false,
    order: 0,
    archivedAt: null,
  };
}

function Harness({ canCreateFields }: { canCreateFields: boolean }): React.ReactNode {
  const [defs, setDefs] = useState<CustomFieldDef[]>([def("linkedin", "LinkedIn")]);
  const [state, dispatch] = useReducer(wizardReducer, undefined, () =>
    wizardReducer(
      wizardReducer(wizardReducer(initialWizardState(), { type: "setTarget", target: "person" }), {
        type: "loadFile",
        filename: "c.csv",
        headers: ["Full Name", "Profile"],
        rows: [{ "Full Name": "Jane", Profile: "in/jane" }],
      }),
      { type: "batchCreated", batchId: "00000000-0000-4000-8000-000000000001" },
    ),
  );
  return (
    <MapStep
      state={state}
      dispatch={dispatch}
      defs={defs}
      busy={false}
      onContinue={vi.fn()}
      canCreateFields={canCreateFields}
      onFieldCreated={(created) => setDefs((prev) => [...prev, created])}
    />
  );
}

function chooseSelect(label: string, option: string): void {
  fireEvent.click(screen.getByLabelText(label));
  fireEvent.click(screen.getByRole("option", { name: option }));
}

it("hides Create new field from a user who may not create fields", () => {
  render(<Harness canCreateFields={false} />);
  fireEvent.click(screen.getByLabelText("Maps to: Profile"));
  expect(screen.queryByRole("option", { name: CREATE })).not.toBeInTheDocument();
});

it("opens the dialog named after the column and leaves the mapping alone on cancel", () => {
  render(<Harness canCreateFields />);
  chooseSelect("Maps to: Profile", "LinkedIn");
  chooseSelect("Maps to: Profile", CREATE);

  expect(screen.getByRole("dialog")).toBeInTheDocument();
  expect(screen.getByLabelText("Field name")).toHaveValue("Profile");
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByLabelText("Maps to: Profile")).toHaveTextContent("LinkedIn");
});

it("maps the column to the field it just created", async () => {
  net.createDefAction.mockResolvedValueOnce({ ok: true, value: def("profile", "Profile") });
  render(<Harness canCreateFields />);
  chooseSelect("Maps to: Profile", CREATE);
  fireEvent.click(screen.getByRole("button", { name: "Create field" }));

  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(screen.getByLabelText("Maps to: Profile")).toHaveTextContent("Profile");
  fireEvent.click(screen.getByLabelText("Maps to: Full Name"));
  expect(screen.getByRole("option", { name: "Profile" })).toHaveAttribute("data-disabled");
});
