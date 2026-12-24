// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
});

beforeEach(() => {
  listData.mockReturnValue(catalog);
  usageQuery.mockReturnValue({ data: { threads: 3 } });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const catalog = [
  { id: "l1", key: "important", name: "Important", color: "red", order: 0 },
  { id: "l2", key: "newsletter", name: "Newsletter", color: "green", order: 1 },
];
const listData = vi.fn<() => typeof catalog | undefined>();
const invalidate = vi.fn();
const usageQuery = vi.fn<() => { data: { threads: number } | undefined }>();
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    mailLabels: {
      list: { useQuery: () => ({ data: listData() }) },
      usage: { useQuery: () => usageQuery() },
    },
    useUtils: () => ({ mailLabels: { list: { invalidate } } }),
  },
}));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));

const createMailLabelAction = vi.fn();
const updateMailLabelAction = vi.fn();
const deleteMailLabelAction = vi.fn();
vi.mock("./mailLabelsActions", () => ({
  updateMailLabelAction: (...args: unknown[]) => updateMailLabelAction(...args),
  deleteMailLabelAction: (...args: unknown[]) => deleteMailLabelAction(...args),
  createMailLabelAction: (...args: unknown[]) => createMailLabelAction(...args),
}));

import { MailLabelPicker } from "./MailLabelPicker";

async function open(): Promise<void> {
  await userEvent.setup().click(screen.getByRole("button", { name: /add label/i }));
}

describe("MailLabelPicker", () => {
  it("lists catalog labels and toggles one on by key", async () => {
    const onToggle = vi.fn();
    render(<MailLabelPicker value={[]} onToggle={onToggle} />);
    await open();
    expect(screen.getByText("Important")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByText("Newsletter"));
    expect(onToggle).toHaveBeenCalledWith("newsletter", true);
  });

  it("marks an applied label selected and toggles it off", async () => {
    const onToggle = vi.fn();
    render(<MailLabelPicker value={["important"]} onToggle={onToggle} />);
    await open();
    await userEvent.setup().click(screen.getByText("Important"));
    expect(onToggle).toHaveBeenCalledWith("important", false);
  });

  it("offers an inline create for a novel search term and applies the new key", async () => {
    createMailLabelAction.mockResolvedValue({ ok: true, value: { key: "vip", name: "VIP" } });
    const onToggle = vi.fn();
    render(<MailLabelPicker value={[]} onToggle={onToggle} />);
    await open();
    const user = userEvent.setup();
    await user.type(screen.getByPlaceholderText(/search or create/i), "VIP");
    await user.click(screen.getByText(/create "VIP"/i));
    await waitFor(() => expect(createMailLabelAction).toHaveBeenCalled());
    expect(onToggle).toHaveBeenCalledWith("vip", true);
    expect(invalidate).toHaveBeenCalled();
  });

  it("does not offer create when the term exactly matches an existing label", async () => {
    render(<MailLabelPicker value={[]} onToggle={vi.fn()} />);
    await open();
    await userEvent.setup().type(screen.getByPlaceholderText(/search or create/i), "Important");
    expect(screen.queryByText(/create "/i)).not.toBeInTheDocument();
  });

  it("gives the dashed trigger the token border instead of a fixed gray", () => {
    render(<MailLabelPicker value={[]} onToggle={vi.fn()} />);
    const trigger = screen.getByRole("button", { name: /add label/i });
    expect(trigger).toHaveClass("border-dashed", "hover:border-muted-foreground");
    expect(trigger.className).not.toMatch(/-gray-/);
  });

  it("renames and recolors a label from its pencil without toggling it", async () => {
    updateMailLabelAction.mockResolvedValue({ ok: true, value: { id: "l2" } });
    const onToggle = vi.fn();
    render(<MailLabelPicker value={[]} onToggle={onToggle} />);
    await open();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Edit Newsletter" }));
    const name = screen.getByRole("textbox", { name: "Label name" });
    expect(name).toHaveValue("Newsletter");
    await user.clear(name);
    await user.type(name, "News{Enter}");
    await waitFor(() =>
      expect(updateMailLabelAction).toHaveBeenCalledWith("csrf", {
        id: "l2",
        name: "News",
        color: "green",
      }),
    );
    expect(invalidate).toHaveBeenCalled();
    expect(onToggle).not.toHaveBeenCalled();
    expect(await screen.findByPlaceholderText(/search or create/i)).toBeInTheDocument();
  });

  it("keeps the form open and says why when the new name is taken", async () => {
    updateMailLabelAction.mockResolvedValue({ ok: false, error: { id: "E_GMAIL_034" } });
    render(<MailLabelPicker value={[]} onToggle={vi.fn()} />);
    await open();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Edit Newsletter" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Another label already has this name.",
    );
    expect(screen.getByRole("textbox", { name: "Label name" })).toBeInTheDocument();
  });

  it("deletes a label only after a confirmation that says how many conversations have it", async () => {
    deleteMailLabelAction.mockResolvedValue({ ok: true, value: { id: "l2" } });
    render(<MailLabelPicker value={[]} onToggle={vi.fn()} />);
    await open();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Delete Newsletter" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("3 conversations");
    expect(deleteMailLabelAction).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(deleteMailLabelAction).toHaveBeenCalledWith("csrf", { id: "l2" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(invalidate).toHaveBeenCalled();
  });

  it("keeps the dialog open with an error when the delete fails", async () => {
    deleteMailLabelAction.mockResolvedValue({ ok: false, error: { id: "E_DB_001" } });
    render(<MailLabelPicker value={[]} onToggle={vi.fn()} />);
    await open();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Delete Newsletter" }));
    await screen.findByRole("alertdialog");
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByText(/couldn't delete the label/i)).toBeInTheDocument();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("goes back to a fresh list when the label being edited was deleted by someone else", async () => {
    updateMailLabelAction.mockResolvedValue({ ok: false, error: { id: "E_GMAIL_035" } });
    render(<MailLabelPicker value={[]} onToggle={vi.fn()} />);
    await open();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Edit Newsletter" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/someone deleted that label/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/search or create/i)).toBeInTheDocument();
    expect(invalidate).toHaveBeenCalled();
  });

  it("puts the focus in the delete dialog and lets it be cancelled while counting", async () => {
    usageQuery.mockReturnValue({ data: undefined });
    render(<MailLabelPicker value={[]} onToggle={vi.fn()} />);
    await open();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Delete Newsletter" }));
    const cancel = await screen.findByRole("button", { name: "Cancel" });
    await waitFor(() => expect(cancel).toHaveFocus());
    await user.click(cancel);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("keeps Delete disabled until the count is known", async () => {
    usageQuery.mockReturnValue({ data: undefined });
    render(<MailLabelPicker value={[]} onToggle={vi.fn()} />);
    await open();
    await userEvent.setup().click(screen.getByRole("button", { name: "Delete Newsletter" }));
    await screen.findByRole("alertdialog");
    expect(screen.getByRole("button", { name: "Delete" })).toBeDisabled();
  });
});
