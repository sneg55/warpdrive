// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const { patchContactCustomFieldAction } = vi.hoisted(() => ({
  patchContactCustomFieldAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/features/contacts/actions", () => ({ patchContactCustomFieldAction }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));

import { ContactCustomFieldRows } from "./ContactCustomFieldRows";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const def = {
  id: "d",
  targetEntity: "person" as const,
  type: "text" as const,
  name: "X URL",
  key: "X URL",
  options: [],
  isRequired: false,
  isImportant: false,
  showInAddForm: false,
  order: 0,
  archivedAt: null,
};

function editAndSave(onSaved: () => void): void {
  render(
    <ContactCustomFieldRows
      contact={{ kind: "person", id: "p1", customFields: { "X URL": "https://x.com/old" } }}
      defs={[def]}
      currency="USD"
      onSaved={onSaved}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Edit X URL" }));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "https://x.com/new" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
}

it("tells the surface a custom field was committed", async () => {
  patchContactCustomFieldAction.mockResolvedValue({ ok: true, value: { id: "p1" } });
  const onSaved = vi.fn();
  editAndSave(onSaved);
  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
});

it("does not announce a custom field save the server refused", async () => {
  patchContactCustomFieldAction.mockResolvedValue({ ok: false, error: { id: "E_PERM_001" } });
  const onSaved = vi.fn();
  editAndSave(onSaved);
  await waitFor(() => expect(patchContactCustomFieldAction).toHaveBeenCalled());
  expect(onSaved).not.toHaveBeenCalled();
});
