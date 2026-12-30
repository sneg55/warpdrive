// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { CustomFieldDef } from "@/types/customFields";
import { RangeControl } from "./render.range-control";
import { DateControl } from "./render.widget-controls";

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
});

afterEach(cleanup);

function def(overrides: Partial<CustomFieldDef>): CustomFieldDef {
  return {
    id: "cf1",
    targetEntity: "deal",
    type: "date",
    name: "Kickoff",
    key: "kickoff",
    options: [],
    isRequired: false,
    isImportant: false,
    showInAddForm: false,
    order: 0,
    archivedAt: null,
    ...overrides,
  };
}

describe("date display in the form controls", () => {
  it("shows a picked date as a short month date", () => {
    render(
      <DateControl
        id="x"
        def={def({ type: "date", name: "Kickoff" })}
        value="2027-01-05"
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByLabelText("Kickoff")).toHaveTextContent("Jan 5, 2027");
  });
});

describe("RangeControl", () => {
  it("edits a date range with the date picker", async () => {
    const onChange = vi.fn();
    render(
      <RangeControl
        def={def({ type: "date_range", name: "Trial" })}
        value={{ start: "2027-01-05", end: "2027-02-01" }}
        onChange={onChange}
        inputType="date"
      />,
    );
    expect(screen.getByRole("button", { name: "Trial end" })).toHaveTextContent("Feb 1, 2027");
    const start = screen.getByRole("button", { name: "Trial start" });
    expect(start).toHaveTextContent("Jan 5, 2027");
    fireEvent.click(start);
    fireEvent.click(await screen.findByText("15"));
    expect(onChange).toHaveBeenCalledWith({ start: "2027-01-15", end: "2027-02-01" });
  });

  it("edits a time range with the time picker", () => {
    const onChange = vi.fn();
    render(
      <RangeControl
        def={def({ type: "time_range", name: "Hours" })}
        value={{ start: "", end: "17:00" }}
        onChange={onChange}
        inputType="time"
      />,
    );
    const start = screen.getByLabelText("Hours start");
    expect(start).toHaveAttribute("placeholder", "h:mm");
    fireEvent.change(start, { target: { value: "930" } });
    fireEvent.blur(start);
    expect(onChange).toHaveBeenCalledWith({ start: "09:30", end: "17:00" });
  });
});
