// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it, type Mock, vi } from "vitest";
import type { CustomFieldDef } from "@/types/customFields";
import type { Denial } from "@/types/denial";
import { CreateFieldDialog } from "./CreateFieldDialog";

type ColumnValuesQuery = {
  data: { values: string[]; truncated: boolean } | undefined;
  isError: boolean;
  isLoading: boolean;
  error?: { message: string; data?: { denial?: Denial } };
};

type ColumnValuesFor = (input: { splitMultiOption: boolean }) => ColumnValuesQuery;

const net = vi.hoisted((): { values: ColumnValuesFor; createDefAction: Mock } => ({
  values: () => ({ data: undefined, isError: false, isLoading: false }),
  createDefAction: vi.fn(),
}));

function serverValues(values: string[], truncated = false): ColumnValuesQuery {
  return { data: { values, truncated }, isError: false, isLoading: false };
}

vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("@/features/custom-fields/actions", () => ({ createDefAction: net.createDefAction }));
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    import: {
      columnValues: {
        useQuery: (input: { splitMultiOption: boolean }, opts: { enabled: boolean }) =>
          opts.enabled ? net.values(input) : { data: undefined, isError: false },
      },
    },
  },
}));

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
});

beforeEach(() => {
  net.values = (input) =>
    serverValues(input.splitMultiOption ? ["Gold", "Plus", "Silver"] : ["Gold, Plus", "Silver"]);
  net.createDefAction.mockImplementation((input: { name: string }) =>
    Promise.resolve({ ok: true, value: createdDef(input.name) }),
  );
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function createdDef(name: string): CustomFieldDef {
  return {
    id: "def-1",
    targetEntity: "person",
    type: "text",
    name,
    key: "profile",
    options: [],
    isRequired: false,
    isImportant: false,
    showInAddForm: false,
    order: 0,
    archivedAt: null,
  };
}

function renderDialog(overrides: { onCreated?: () => void; onCancel?: () => void } = {}) {
  const onCreated = overrides.onCreated ?? vi.fn();
  const onCancel = overrides.onCancel ?? vi.fn();
  render(
    <CreateFieldDialog
      batchId="b1"
      header="Profile"
      target="person"
      onCreated={onCreated}
      onCancel={onCancel}
    />,
  );
  return { onCreated, onCancel };
}

function chooseType(label: string): void {
  fireEvent.click(screen.getByLabelText("Field type"));
  fireEvent.click(screen.getByRole("option", { name: label }));
}

function optionLabelsSent(): string[] {
  const input = net.createDefAction.mock.calls[0]?.[0] as { options?: { label: string }[] };
  return (input.options ?? []).map((o) => o.label);
}

it("prefills the name from the column, shows where the field lands, and creates a text field", async () => {
  const { onCreated } = renderDialog();
  expect(screen.getByLabelText("Field name")).toHaveValue("Profile");
  expect(screen.getByText("Person")).toBeInTheDocument();
  expect(screen.getByLabelText("Field type")).toHaveTextContent("text");

  fireEvent.click(screen.getByRole("button", { name: "Create field" }));

  await waitFor(() => expect(onCreated).toHaveBeenCalledWith(createdDef("Profile")));
  expect(net.createDefAction).toHaveBeenCalledWith(
    { targetEntity: "person", type: "text", name: "Profile", options: undefined },
    "csrf",
  );
});

it("prefills single-option choices with the column's distinct values", async () => {
  renderDialog();
  chooseType("single option");
  expect(screen.getByLabelText("Options")).toHaveValue("Gold, Plus\nSilver");

  fireEvent.click(screen.getByRole("button", { name: "Create field" }));

  await waitFor(() => expect(net.createDefAction).toHaveBeenCalled());
  expect(optionLabelsSent()).toEqual(["Gold, Plus", "Silver"]);
});

it("asks the server for split multi-option labels and keeps the user's edits", async () => {
  renderDialog();
  chooseType("multi option");
  expect(screen.getByLabelText("Options")).toHaveValue("Gold\nPlus\nSilver");
  fireEvent.change(screen.getByLabelText("Options"), { target: { value: "Gold\n\nBronze\nGold" } });

  fireEvent.click(screen.getByRole("button", { name: "Create field" }));

  await waitFor(() => expect(net.createDefAction).toHaveBeenCalled());
  expect(optionLabelsSent()).toEqual(["Gold", "Bronze"]);
});

it("says so inline when an option field has no options, without creating it", () => {
  net.values = () => serverValues([]);
  renderDialog();
  chooseType("single option");
  fireEvent.click(screen.getByRole("button", { name: "Create field" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Add at least one option.");
  expect(net.createDefAction).not.toHaveBeenCalled();
});

it("tells the user when the column's values could not be loaded", () => {
  net.values = () => ({ data: undefined, isError: true, isLoading: false });
  renderDialog();
  chooseType("single option");
  expect(screen.getByText(/Could not load this column's values/)).toBeInTheDocument();
});

it("names the missing permission when the column's values are denied", () => {
  net.values = () => ({
    data: undefined,
    isError: true,
    isLoading: false,
    error: {
      message: "E_PERM_001",
      data: { denial: { kind: "flag", flag: "data.import" } },
    },
  });
  renderDialog();
  chooseType("single option");
  expect(screen.getByText(/importing data/)).toBeInTheDocument();
});

it("says the column's values are loading while they load", () => {
  net.values = () => ({ data: undefined, isError: false, isLoading: true });
  renderDialog();
  chooseType("single option");
  expect(screen.getByText("Loading this column's values...")).toBeInTheDocument();
});

it("keeps the dialog open with an inline error when the name is taken", async () => {
  net.createDefAction.mockResolvedValueOnce({ ok: false, error: { id: "E_CF_001" } });
  const { onCreated } = renderDialog();
  fireEvent.click(screen.getByRole("button", { name: "Create field" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("already exists");
  expect(onCreated).not.toHaveBeenCalled();
});

it("shows an inline error when the user may not create fields", async () => {
  net.createDefAction.mockResolvedValueOnce({ ok: false, error: { id: "E_PERM_001" } });
  renderDialog();
  fireEvent.click(screen.getByRole("button", { name: "Create field" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("do not have permission");
});

it("shows an inline error when the request itself fails", async () => {
  net.createDefAction.mockRejectedValueOnce(new Error("offline"));
  renderDialog();
  fireEvent.click(screen.getByRole("button", { name: "Create field" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not create the field");
});

it("asks for a name instead of creating a field without one", () => {
  renderDialog();
  fireEvent.change(screen.getByLabelText("Field name"), { target: { value: "  " } });
  fireEvent.click(screen.getByRole("button", { name: "Create field" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Enter a field name.");
  expect(net.createDefAction).not.toHaveBeenCalled();
});

it("cancels without creating anything", () => {
  const { onCancel } = renderDialog();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(onCancel).toHaveBeenCalled();
  expect(net.createDefAction).not.toHaveBeenCalled();
});

it("says when the column had more values than the list holds", () => {
  net.values = () => serverValues(["A", "B"], true);
  renderDialog();
  chooseType("single option");
  expect(screen.getByText(/first 100 values/)).toBeInTheDocument();
});

it("cannot be dismissed while the field is being created", () => {
  net.createDefAction.mockReturnValueOnce(new Promise(() => undefined));
  const { onCancel } = renderDialog();
  fireEvent.click(screen.getByRole("button", { name: "Create field" }));

  expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(onCancel).not.toHaveBeenCalled();
  expect(screen.getByRole("dialog")).toBeInTheDocument();
});
