// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { InviteeField } from "@/constants/scheduling";
import { InviteeFieldsEditor } from "./InviteeFieldsEditor";
import { press } from "./schedulerTestKit";

afterEach(cleanup);

const seen = vi.fn<(fields: InviteeField[]) => void>();
const field = (id: string, label: string) => ({ id, label, required: false });

function Harness({ start = [] }: { start?: InviteeField[] }) {
  const [fields, setFields] = useState(start);
  return (
    <InviteeFieldsEditor
      fields={fields}
      problems={{ b: "Enter a question, or remove it." }}
      onChange={(next) => {
        seen(next);
        setFields(next);
      }}
    />
  );
}

it("adds a question, ready to type, and marks it required", async () => {
  render(<Harness />);
  await press("Add question");
  expect(screen.getByRole("textbox", { name: "Question 1" })).toHaveFocus();
  await userEvent.keyboard("Company size");
  await userEvent.click(screen.getByRole("switch", { name: "Question 1 is required" }));
  expect(seen).toHaveBeenLastCalledWith([
    { id: expect.any(String), label: "Company size", required: true },
  ]);
});

it("removes one question, keeping the others and the focus", async () => {
  render(<Harness start={[field("a", "Size"), field("b", ""), field("c", "Topic")]} />);
  expect(screen.getByRole("textbox", { name: "Question 2" })).toHaveAccessibleDescription(
    "Enter a question, or remove it.",
  );
  await press("Remove question 2");
  expect(seen).toHaveBeenLastCalledWith([field("a", "Size"), field("c", "Topic")]);
  expect(screen.getByRole("button", { name: "Add question" })).toHaveFocus();
});

it("stops at 10 questions", () => {
  render(<Harness start={Array.from({ length: 10 }, (_, i) => field(`f${i}`, `Q${i}`))} />);
  expect(screen.getByRole("button", { name: "Add question" })).toBeDisabled();
});
