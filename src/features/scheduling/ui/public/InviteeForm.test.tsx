// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InviteeForm } from "./InviteeForm";
import { EMPTY_DRAFT, type InviteeDraft } from "./inviteeDraft";
import { linkView, NINE } from "./publicPageTestKit";

afterEach(cleanup);

const CLOCK = { zone: "Europe/Berlin", hour12: false };

function open(first: InviteeDraft = EMPTY_DRAFT, pending = false) {
  const onSubmit = vi.fn();
  function Harness() {
    const [draft, setDraft] = useState(first);
    return (
      <InviteeForm
        fields={linkView.inviteeFields}
        start={NINE}
        clock={CLOCK}
        draft={draft}
        onDraftChange={setDraft}
        code={{ state: "unneeded" }}
        onResendCode={vi.fn()}
        pending={pending}
        failure={null}
        onBack={vi.fn()}
        onSubmit={onSubmit}
      />
    );
  }
  render(<Harness />);
  return onSubmit;
}

const submit = () => userEvent.click(screen.getByRole("button", { name: /^Book/ }));
const filled = { name: "Jane", email: "jane@example.com", answers: { size: "50" }, code: "" };

describe("InviteeForm", () => {
  it("lists name, email, then the link's fields in order, with required ones marked", () => {
    open();
    const boxes = screen.getAllByRole("textbox");
    expect(boxes.map((box) => (box as HTMLInputElement).labels?.[0]?.textContent)).toEqual([
      "Name *",
      "Email *",
      "Company size *",
      "Topic",
    ]);
    expect(boxes.map((box) => (box as HTMLInputElement).required)).toEqual([
      true,
      true,
      true,
      false,
    ]);
  });

  it("shows and announces each missing field, focuses the first and sends nothing", async () => {
    const onSubmit = open();
    await submit();
    expect(screen.getByLabelText(/^Name/)).toHaveAccessibleDescription("Enter your name.");
    expect(screen.getByLabelText(/^Email/)).toHaveAccessibleDescription(
      "Enter your email address.",
    );
    expect(screen.getByLabelText(/^Company size/)).toHaveAccessibleDescription("Fill this in.");
    expect(screen.getByLabelText(/^Topic/)).toBeValid();
    expect(screen.getAllByRole("alert")).toHaveLength(3);
    expect(screen.getByLabelText(/^Name/)).toHaveFocus();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it.each([
    ["Email", { ...filled, email: "jane@example" }, "Enter a valid email address."],
    ["Name", { ...filled, name: "a".repeat(101) }, "Use 100 characters or fewer."],
    [
      "Email",
      { ...filled, email: `${"a".repeat(250)}@example.com` },
      "Use 254 characters or fewer.",
    ],
    [
      "Topic",
      { ...filled, answers: { size: "1", topic: "a".repeat(501) } },
      "Use 500 characters or fewer.",
    ],
  ])("refuses a bad %s", async (label, draft, message) => {
    const onSubmit = open(draft);
    await submit();
    expect(screen.getByLabelText(new RegExp(`^${label}`))).toHaveAccessibleDescription(message);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("clears a field's error as soon as it is edited", async () => {
    open();
    await submit();
    await userEvent.type(screen.getByLabelText(/^Name/), "J");
    expect(screen.getByLabelText(/^Name/)).toBeValid();
    expect(screen.queryByText("Enter your name.")).toBeNull();
  });

  it("sends once when everything is filled in", async () => {
    const onSubmit = open(filled);
    await submit();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("cannot be sent again while it is being sent", () => {
    const onSubmit = open(filled, true);
    const button = screen.getByRole("button", { name: "Booking" });
    expect(button).toBeDisabled();
    const form = button.closest("form");
    if (form !== null) fireEvent.submit(form);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
