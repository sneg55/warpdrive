// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { stubRadixPointer } from "./leadsInboxTestMocks";

vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    labels: {
      listByTarget: { useQuery: () => ({ data: [{ name: "Hot" }, { name: "Cold" }] }) },
    },
  },
}));

import { BulkEditPanel } from "./BulkEditPanel";

beforeAll(stubRadixPointer);
afterEach(cleanup);

function renderPanel(count = 2) {
  const onApply = vi.fn();
  render(
    <BulkEditPanel
      count={count}
      archived={false}
      assignableUsers={[{ id: "u1", name: "Ada" }]}
      onApply={onApply}
      onConvert={() => {}}
      onClear={() => {}}
    />,
  );
  return { onApply };
}

async function pickOwner(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.click(screen.getByRole("combobox", { name: "Change owner" }));
  await user.click(screen.getByRole("option", { name: "Ada" }));
}

describe("BulkEditPanel change owner", () => {
  it("asks first, naming the lead count and the new owner, then changes on confirm", async () => {
    const user = userEvent.setup();
    const { onApply } = renderPanel();
    await pickOwner(user);

    expect(screen.getByRole("alertdialog")).toHaveAccessibleName(
      "Change the owner of 2 leads to Ada?",
    );
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      "You may lose sight of leads that only their owner can see.",
    );
    expect(onApply).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Change owner" }));
    expect(onApply).toHaveBeenCalledWith({ ownerId: "u1" });
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("says lead for a single one and changes nothing on cancel", async () => {
    const user = userEvent.setup();
    const { onApply } = renderPanel(1);
    await pickOwner(user);

    expect(screen.getByRole("alertdialog")).toHaveAccessibleName(
      "Change the owner of 1 lead to Ada?",
    );
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onApply).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});

describe("BulkEditPanel set label menu", () => {
  it("is a menu worked from the keyboard, returning focus on Escape", async () => {
    const user = userEvent.setup();
    const { onApply } = renderPanel();
    const trigger = screen.getByRole("button", { name: "Set label" });
    trigger.focus();

    await user.keyboard("{Enter}");
    expect(screen.getByRole("menu")).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Hot" })).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Cold" })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(trigger).toHaveFocus();
    expect(onApply).not.toHaveBeenCalled();

    await user.keyboard("{Enter}{ArrowDown}{Enter}");
    expect(onApply).toHaveBeenCalledWith({ labels: ["Cold"] });
  });
});

describe("BulkEditPanel delete", () => {
  it("asks first, naming how many leads go, and deletes only on confirm", async () => {
    const user = userEvent.setup();
    const { onApply } = renderPanel(3);
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByRole("alertdialog")).toHaveAccessibleName("Delete 3 leads?");
    expect(onApply).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(onApply).toHaveBeenCalledExactlyOnceWith({ deleted: true });
  });

  it("deletes nothing on cancel", async () => {
    const user = userEvent.setup();
    const { onApply } = renderPanel();
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onApply).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});
