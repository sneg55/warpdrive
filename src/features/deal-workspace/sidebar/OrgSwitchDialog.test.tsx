// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { OrgSwitchDialog } from "./OrgSwitchDialog";

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
  global.ResizeObserver = class {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  };
});

afterEach(cleanup);

const options = [
  { id: "o1", name: "Acme Inc" },
  { id: "o2", name: "Globex" },
];

function renderDialog(currentOrgId: string | null) {
  const onSave = vi.fn(async () => {});
  render(
    <OrgSwitchDialog
      open
      currentOrgId={currentOrgId}
      options={options}
      onOpenChange={() => {}}
      onSave={onSave}
    />,
  );
  return { onSave };
}

const saveButton = () => screen.getByRole("button", { name: "Save" });

describe("OrgSwitchDialog", () => {
  it("cannot save while the current organization is still picked", () => {
    renderDialog("o1");
    expect(saveButton()).toBeDisabled();
  });

  it("cannot save with no organization picked", () => {
    renderDialog(null);
    expect(saveButton()).toBeDisabled();
  });

  it("saves a different organization once one is picked", async () => {
    const user = userEvent.setup();
    const { onSave } = renderDialog("o1");
    await user.click(screen.getByLabelText("Organization"));
    await user.click(screen.getByText("Globex"));
    await user.click(saveButton());
    expect(onSave).toHaveBeenCalledWith("o2");
  });
});
