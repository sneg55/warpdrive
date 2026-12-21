// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

type SaveResult = { ok: true; value: { id: string } } | { ok: false; error: { id: string } };
const { updatePersonAction, createOrgAction } = vi.hoisted(() => ({
  updatePersonAction: vi.fn<(...args: unknown[]) => Promise<SaveResult>>(() =>
    Promise.resolve({ ok: true, value: { id: "p1" } }),
  ),
  createOrgAction: vi.fn(() => Promise.resolve({ ok: true, value: { id: "new-org" } })),
}));
vi.mock("@/features/contacts/actions", () => ({ updatePersonAction, createOrgAction }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));

import { PersonOrgField } from "./PersonOrgField";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const north = { id: "o1", name: "North Labs" };
const options = [north, { id: "o2", name: "Union Dynamics" }];

function renderField(over: Partial<React.ComponentProps<typeof PersonOrgField>> = {}) {
  const onSaved = vi.fn();
  render(
    <PersonOrgField
      personId="p1"
      orgId="o1"
      orgName="North Labs"
      orgOptions={options}
      onSaved={onSaved}
      {...over}
    />,
  );
  return onSaved;
}

function pick(name: string): void {
  fireEvent.change(screen.getByLabelText("Organization"), { target: { value: name } });
  fireEvent.mouseDown(screen.getByRole("button", { name }));
}

describe("PersonOrgField", () => {
  it("moves the person to another organization", async () => {
    const onSaved = renderField();
    fireEvent.click(screen.getByRole("button", { name: "Edit Organization" }));
    expect(screen.getByLabelText("Organization")).toHaveValue("North Labs");
    pick("Union Dynamics");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(updatePersonAction).toHaveBeenCalledWith({ id: "p1", orgId: "o2" }, "csrf");
  });

  it("assigns an organization to a person who has none", async () => {
    const onSaved = renderField({ orgId: null, orgName: null });
    fireEvent.click(screen.getByRole("button", { name: "Add organization" }));
    pick("North Labs");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(updatePersonAction).toHaveBeenCalledWith({ id: "p1", orgId: "o1" }, "csrf");
  });

  it("removes the organization when the field is cleared", async () => {
    const onSaved = renderField();
    fireEvent.click(screen.getByRole("button", { name: "Edit Organization" }));
    fireEvent.change(screen.getByLabelText("Organization"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(updatePersonAction).toHaveBeenCalledWith({ id: "p1", orgId: null }, "csrf");
  });

  it("reuses the organization it created when saving the person fails and is retried", async () => {
    updatePersonAction.mockResolvedValueOnce({ ok: false, error: { id: "E_PERM_001" } });
    const onSaved = renderField({ orgId: null, orgName: null });
    fireEvent.click(screen.getByRole("button", { name: "Add organization" }));
    fireEvent.change(screen.getByLabelText("Organization"), { target: { value: "Brand New Co" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(updatePersonAction).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled());
    expect(screen.getByRole("alert")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(createOrgAction).toHaveBeenCalledTimes(1);
    expect(updatePersonAction).toHaveBeenLastCalledWith({ id: "p1", orgId: "new-org" }, "csrf");
  });

  it("says the organization is hidden instead of offering to add one", () => {
    renderField({ orgId: "o9", orgName: null });
    expect(screen.getByText("Hidden organization")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add organization" })).not.toBeInTheDocument();
  });

  it("keeps a hidden organization when the box is opened and left empty", () => {
    renderField({ orgId: "o9", orgName: null });
    fireEvent.click(screen.getByRole("button", { name: "Edit Organization" }));
    fireEvent.blur(screen.getByLabelText("Organization"));
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("does not let a name be typed as new before the organization list has loaded", () => {
    renderField({ orgId: null, orgName: null, orgOptions: undefined });
    fireEvent.click(screen.getByRole("button", { name: "Add organization" }));
    expect(screen.queryByLabelText("Organization")).not.toBeInTheDocument();
    expect(screen.getByText("Loading organizations...")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("is read-only for someone who cannot edit the person", () => {
    renderField({ canEdit: false });
    expect(screen.getByRole("link", { name: "North Labs" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit Organization" })).not.toBeInTheDocument();
  });

  it("locks the box while saving and recovers when the request itself fails", async () => {
    let fail: (e: Error) => void = () => undefined;
    updatePersonAction.mockReturnValueOnce(
      new Promise((_, reject) => {
        fail = reject;
      }),
    );
    renderField();
    fireEvent.click(screen.getByRole("button", { name: "Edit Organization" }));
    pick("Union Dynamics");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByLabelText("Organization")).toBeDisabled());
    fail(new Error("network"));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByLabelText("Organization")).toBeEnabled();
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });
});
