// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EntityCombobox } from "./EntityCombobox";

afterEach(cleanup);

const ORGS = [
  { id: "or1", name: "Acme Inc" },
  { id: "or2", name: "Beta LLC" },
];

function renderCombobox(overrides: Partial<React.ComponentProps<typeof EntityCombobox>> = {}) {
  const onSelectExisting = vi.fn();
  const onCreateNew = vi.fn();
  const onClear = vi.fn();
  render(
    <EntityCombobox
      label="Organization"
      options={ORGS}
      createLabel={(q) => `Add '${q}' as new organization`}
      onSelectExisting={onSelectExisting}
      onCreateNew={onCreateNew}
      onClear={onClear}
      {...overrides}
    />,
  );
  return { onSelectExisting, onCreateNew, onClear };
}

describe("EntityCombobox", () => {
  it("renders a labelled text input (not a fixed dropdown)", () => {
    renderCombobox();
    const input = screen.getByLabelText("Organization");
    expect(input).toBeInTheDocument();
    expect(input.tagName).toBe("INPUT");
  });

  it("stays closed when the input is only focused (e.g. modal autofocus on mount)", () => {
    renderCombobox();
    fireEvent.focus(screen.getByLabelText("Organization"));
    expect(screen.queryByText("Acme Inc")).toBeNull();
    expect(screen.queryByText("Beta LLC")).toBeNull();
  });

  it("opens the option list when the user clicks the input", () => {
    renderCombobox();
    fireEvent.click(screen.getByLabelText("Organization"));
    expect(screen.getByText("Acme Inc")).toBeInTheDocument();
    expect(screen.getByText("Beta LLC")).toBeInTheDocument();
  });

  it("filters existing options by the typed query", () => {
    renderCombobox();
    fireEvent.focus(screen.getByLabelText("Organization"));
    fireEvent.change(screen.getByLabelText("Organization"), { target: { value: "ac" } });
    expect(screen.getByText("Acme Inc")).toBeInTheDocument();
    expect(screen.queryByText("Beta LLC")).toBeNull();
  });

  it("offers a create-new row for a query that matches no existing option", () => {
    renderCombobox();
    fireEvent.change(screen.getByLabelText("Organization"), { target: { value: "test" } });
    expect(screen.getByText(/Add 'test' as new organization/)).toBeInTheDocument();
  });

  it("does not offer create-new when the query exactly matches an existing option", () => {
    renderCombobox();
    fireEvent.change(screen.getByLabelText("Organization"), { target: { value: "Acme Inc" } });
    expect(screen.queryByText(/as new organization/)).toBeNull();
  });

  it("selects an existing option by its id", () => {
    const { onSelectExisting } = renderCombobox();
    fireEvent.change(screen.getByLabelText("Organization"), { target: { value: "beta" } });
    fireEvent.mouseDown(screen.getByText("Beta LLC"));
    expect(onSelectExisting).toHaveBeenCalledWith("or2");
  });

  it("creates a new entity with the trimmed query and shows a NEW badge", () => {
    const { onCreateNew } = renderCombobox();
    fireEvent.change(screen.getByLabelText("Organization"), { target: { value: "  test  " } });
    fireEvent.mouseDown(screen.getByText(/Add 'test' as new organization/));
    expect(onCreateNew).toHaveBeenCalledWith("test");
    expect(screen.getByText("NEW")).toBeInTheDocument();
  });

  it("clears the selection when the input is emptied", () => {
    const { onClear } = renderCombobox();
    fireEvent.change(screen.getByLabelText("Organization"), { target: { value: "x" } });
    fireEvent.change(screen.getByLabelText("Organization"), { target: { value: "" } });
    expect(onClear).toHaveBeenCalled();
  });

  it("commits a typed name as create-new on blur when no menu row is clicked", () => {
    const { onCreateNew } = renderCombobox();
    fireEvent.change(screen.getByLabelText("Organization"), { target: { value: "Globex" } });
    fireEvent.blur(screen.getByLabelText("Organization"));
    expect(onCreateNew).toHaveBeenCalledWith("Globex");
  });

  it("selects an exact existing match on blur instead of creating a duplicate", () => {
    const { onSelectExisting, onCreateNew } = renderCombobox();
    fireEvent.change(screen.getByLabelText("Organization"), { target: { value: "acme inc" } });
    fireEvent.blur(screen.getByLabelText("Organization"));
    expect(onSelectExisting).toHaveBeenCalledWith("or1");
    expect(onCreateNew).not.toHaveBeenCalled();
  });

  it("re-reconciles a committed selection that was edited before blur", () => {
    const { onSelectExisting, onCreateNew } = renderCombobox();
    fireEvent.change(screen.getByLabelText("Organization"), { target: { value: "beta" } });
    fireEvent.mouseDown(screen.getByText("Beta LLC"));
    expect(onSelectExisting).toHaveBeenLastCalledWith("or2");
    fireEvent.change(screen.getByLabelText("Organization"), { target: { value: "Beta Global" } });
    fireEvent.blur(screen.getByLabelText("Organization"));
    expect(onCreateNew).toHaveBeenCalledWith("Beta Global");
  });

  it("clears on blur when the field is empty", () => {
    const { onClear } = renderCombobox();
    fireEvent.focus(screen.getByLabelText("Organization"));
    fireEvent.blur(screen.getByLabelText("Organization"));
    expect(onClear).toHaveBeenCalled();
  });

  it("warns after creating a new entity that resembles an existing one", () => {
    renderCombobox({
      options: [{ id: "or3", name: "test org" }],
      similarWarning: "Similar organization already exists.",
    });
    fireEvent.change(screen.getByLabelText("Organization"), { target: { value: "test" } });
    fireEvent.mouseDown(screen.getByText(/Add 'test' as new organization/));
    expect(screen.getByText("Similar organization already exists.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Review" })).toBeInTheDocument();
  });

  it("reopens the dropdown with the similar matches when Review is clicked", () => {
    renderCombobox({
      options: [{ id: "or3", name: "test org" }],
      similarWarning: "Similar organization already exists.",
    });
    fireEvent.change(screen.getByLabelText("Organization"), { target: { value: "test" } });
    fireEvent.mouseDown(screen.getByText(/Add 'test' as new organization/));
    expect(screen.queryByText("test org")).toBeNull();
    fireEvent.mouseDown(screen.getByRole("button", { name: "Review" }));
    expect(screen.getByText("test org")).toBeInTheDocument();
  });

  it("Review lists a similar option even when it is not a substring of the typed name", () => {
    const { onSelectExisting } = renderCombobox({
      options: [{ id: "or1", name: "Acme Inc" }],
      similarWarning: "Similar organization already exists.",
    });
    fireEvent.change(screen.getByLabelText("Organization"), { target: { value: "Acme Global" } });
    fireEvent.mouseDown(screen.getByText(/Add 'Acme Global' as new organization/));
    fireEvent.mouseDown(screen.getByRole("button", { name: "Review" }));
    fireEvent.mouseDown(screen.getByText("Acme Inc"));
    expect(onSelectExisting).toHaveBeenCalledWith("or1");
  });

  it("does not warn when the new name resembles nothing existing", () => {
    renderCombobox({
      options: [{ id: "or3", name: "test org" }],
      similarWarning: "Similar organization already exists.",
    });
    fireEvent.change(screen.getByLabelText("Organization"), { target: { value: "Globex" } });
    fireEvent.mouseDown(screen.getByText(/Add 'Globex' as new organization/));
    expect(screen.queryByText("Similar organization already exists.")).toBeNull();
  });

  it("fires onPick only on an explicit menu choice, never on keystrokes or blur", () => {
    const onPick = vi.fn();
    renderCombobox({ onPick });
    const input = screen.getByLabelText("Organization");
    fireEvent.change(input, { target: { value: "Acme Inc" } });
    fireEvent.change(input, { target: { value: "Gamma" } });
    fireEvent.blur(input);
    expect(onPick).not.toHaveBeenCalled();

    fireEvent.click(input);
    fireEvent.change(input, { target: { value: "Bet" } });
    fireEvent.mouseDown(screen.getByRole("button", { name: "Beta LLC" }));
    expect(onPick).toHaveBeenLastCalledWith({ kind: "existing", id: "or2" });

    fireEvent.change(input, { target: { value: "Gamma" } });
    fireEvent.mouseDown(screen.getByRole("button", { name: "+ Add 'Gamma' as new organization" }));
    expect(onPick).toHaveBeenLastCalledWith({ kind: "new", name: "Gamma" });
  });

  it("Enter commits the typed text through onPick: an exact name picks it, anything else creates", () => {
    const onPick = vi.fn();
    renderCombobox({ onPick });
    const input = screen.getByLabelText("Organization");
    fireEvent.change(input, { target: { value: "beta llc" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onPick).toHaveBeenLastCalledWith({ kind: "existing", id: "or2" });

    fireEvent.change(input, { target: { value: "Gamma" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onPick).toHaveBeenLastCalledWith({ kind: "new", name: "Gamma" });

    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onPick).toHaveBeenCalledTimes(2);
  });

  it("ignores Enter while an IME composition is active", () => {
    const onPick = vi.fn();
    renderCombobox({ onPick });
    const input = screen.getByLabelText("Organization");
    fireEvent.change(input, { target: { value: "Gamma" } });
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    expect(onPick).not.toHaveBeenCalled();
  });

  it("excludeIds hides an option from the menu but still counts it as an exact match", () => {
    const onPick = vi.fn();
    renderCombobox({ onPick, excludeIds: new Set(["or1"]) });
    const input = screen.getByLabelText("Organization");
    fireEvent.click(input);
    expect(screen.queryByRole("button", { name: "Acme Inc" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Beta LLC" })).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "acme inc" } });
    expect(screen.queryByRole("button", { name: /as new organization/ })).not.toBeInTheDocument();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onPick).toHaveBeenLastCalledWith({ kind: "existing", id: "or1" });
  });

  it("Review keeps excluded options out of the similar-match list too", () => {
    renderCombobox({
      options: [
        { id: "or3", name: "test org" },
        { id: "or4", name: "test organisation" },
      ],
      excludeIds: new Set(["or3"]),
      similarWarning: "Similar organization already exists.",
    });
    fireEvent.change(screen.getByLabelText("Organization"), { target: { value: "test" } });
    fireEvent.mouseDown(screen.getByText(/Add 'test' as new organization/));
    fireEvent.mouseDown(screen.getByRole("button", { name: "Review" }));
    expect(screen.getByText("test organisation")).toBeInTheDocument();
    expect(screen.queryByText("test org")).toBeNull();
  });

  it("re-commits the held selection on every Enter so a failed pick can be retried", () => {
    const onPick = vi.fn();
    renderCombobox({ onPick });
    const input = screen.getByLabelText("Organization");
    fireEvent.change(input, { target: { value: "Acme Inc" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onPick).toHaveBeenCalledTimes(2);
    expect(onPick).toHaveBeenLastCalledWith({ kind: "existing", id: "or1" });
  });

  it("commits the initial selection by id on Enter even when another option shares its name", () => {
    const onPick = vi.fn();
    renderCombobox({
      onPick,
      options: [{ id: "dup", name: "Acme Inc" }, ...ORGS],
      initialValue: { id: "or1", name: "Acme Inc" },
    });
    fireEvent.keyDown(screen.getByLabelText("Organization"), { key: "Enter" });
    expect(onPick).toHaveBeenCalledWith({ kind: "existing", id: "or1" });
  });

  it("keeps the NEW badge inside the box when the label is hidden and a warning shows", () => {
    renderCombobox({ hideLabel: true, similarWarning: "Similar organization already exists." });
    const input = screen.getByLabelText("Organization");
    fireEvent.change(input, { target: { value: "Acme" } });
    fireEvent.blur(input);
    const box = screen.getByText("NEW").parentElement;
    expect(box).toBe(input.parentElement);
    expect(box).toHaveClass("relative");
    expect(box).not.toContainElement(screen.getByText("Similar organization already exists."));
  });

  it("draws the list outside its container so a card edge cannot cut it off", () => {
    renderCombobox();
    const input = screen.getByLabelText("Organization");
    fireEvent.click(input);
    const container = input.closest("label")?.parentElement;
    expect(container).not.toContainElement(screen.getByRole("button", { name: "Acme Inc" }));
  });

  it("keeps wheel scrolling in the list away from a dialog's scroll lock", () => {
    const scrollLock = vi.fn();
    document.addEventListener("wheel", scrollLock);
    renderCombobox();
    fireEvent.click(screen.getByLabelText("Organization"));
    fireEvent.wheel(screen.getByRole("button", { name: "Acme Inc" }));
    document.removeEventListener("wheel", scrollLock);
    expect(scrollLock).not.toHaveBeenCalled();
  });

  it("keeps showing the starting list when the parent re-renders with an equal selection", () => {
    const box = (
      <EntityCombobox
        label="Organization"
        options={ORGS}
        createLabel={(q) => q}
        onSelectExisting={vi.fn()}
        onCreateNew={vi.fn()}
        onClear={vi.fn()}
        initialValue={{ id: "or1", name: "Acme Inc" }}
        defaultOpen
      />
    );
    const { rerender } = render(box);
    rerender(<EntityCombobox {...box.props} initialValue={{ id: "or1", name: "Acme Inc" }} />);
    expect(screen.getByRole("button", { name: "Beta LLC" })).toBeInTheDocument();
  });
});
