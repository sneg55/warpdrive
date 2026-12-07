// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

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

const markLostAction = vi.hoisted(() =>
  vi.fn((input: { dealId: string; lostReasonId?: string | null; lostReason?: string | null }) =>
    Promise.resolve({ ok: true as const, value: { id: input.dealId } }),
  ),
);
vi.mock("./actions", () => ({ markLostAction }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
const reportError = vi.fn();
vi.mock("@/features/deal-workspace/DealActionErrorProvider", () => ({
  useDealActionError: () => reportError,
}));

import { MarkLostDialog } from "./MarkLostDialog";

afterEach(() => {
  cleanup();
  markLostAction.mockClear();
  reportError.mockClear();
});

const OPTIONS = [
  { id: "r1", name: "Too expensive" },
  { id: "r2", name: "Bad timing" },
];

function renderDialog(required: boolean, options = OPTIONS) {
  const onSuccess = vi.fn();
  render(
    <MarkLostDialog
      dealId="d1"
      open
      onOpenChange={() => {}}
      lostReasonOptions={options}
      lostReasonRequired={required}
      onSuccess={onSuccess}
    />,
  );
  return { onSuccess };
}

describe("MarkLostDialog when a lost reason is required", () => {
  it("keeps Mark as lost disabled until a preset reason is picked", () => {
    renderDialog(true);
    expect(screen.getByRole("button", { name: "Mark as lost" })).toBeDisabled();
  });

  it("offers only the preset reasons, without a No preset reason option", () => {
    renderDialog(true);
    fireEvent.click(screen.getByLabelText("Lost reason"));
    const options = screen.getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["Too expensive", "Bad timing"]);
  });

  it("submits the picked reason with the comment still optional", async () => {
    const { onSuccess } = renderDialog(true);
    fireEvent.click(screen.getByLabelText("Lost reason"));
    fireEvent.click(screen.getByText("Bad timing"));
    const submit = screen.getByRole("button", { name: "Mark as lost" });
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    await waitFor(() => expect(markLostAction).toHaveBeenCalledTimes(1));
    expect(markLostAction.mock.calls[0]?.[0]).toEqual({
      dealId: "d1",
      lostReasonId: "r2",
      lostReason: null,
    });
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
  });

  it("does not block submit when there are no active preset reasons", () => {
    renderDialog(true, []);
    expect(screen.getByRole("button", { name: "Mark as lost" })).toBeEnabled();
  });
});

describe("MarkLostDialog when a lost reason is optional", () => {
  it("keeps the No preset reason option and an enabled submit", () => {
    renderDialog(false);
    expect(screen.getByRole("button", { name: "Mark as lost" })).toBeEnabled();
    fireEvent.click(screen.getByLabelText("Lost reason"));
    expect(screen.getByRole("option", { name: "No preset reason" })).toBeInTheDocument();
  });
});
