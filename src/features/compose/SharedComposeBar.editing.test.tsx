// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import type { ActivitySeed } from "@/features/deal-workspace/composer/useActivitySeed";

vi.mock("@/lib/trpc-client", () => ({ trpc: { useUtils: () => ({}) } }));
vi.mock("@/features/email/Composer", () => ({ Composer: () => null }));
vi.mock("@/features/email/composer/RichTextBodyLazy", () => ({ preloadRichTextBody: vi.fn() }));
vi.mock("@/features/files/FileAttachments", () => ({ FileAttachments: () => null }));
vi.mock("./ComposeNoteTab", () => ({ ComposeNoteTab: () => null }));
vi.mock("@/features/deal-workspace/composer/ActivityComposerInline", () => ({
  ActivityComposerInline: ({ editing }: { editing?: { subject: string } }) =>
    editing === undefined ? <input aria-label="New activity" /> : <p>Editing {editing.subject}</p>,
}));

import { SharedComposeBar } from "./SharedComposeBar";

afterEach(cleanup);

const onEditCancel = vi.fn();
const bar = (editing: ActivitySeed | null) => (
  <SharedComposeBar
    scope={{ entityType: "deal", entityId: "d1" }}
    emailAccountId={null}
    onActivityCreated={vi.fn()}
    onNoteCreated={vi.fn()}
    editing={editing}
    onEditCancel={onEditCancel}
  />
);
const show = (editing: ActivitySeed | null) => render(bar(editing));

it("keeps a half-typed new activity while the one to edit loads, or fails to", async () => {
  const { rerender } = show(null);
  await userEvent.click(screen.getByRole("button", { name: "Click here to add an activity..." }));
  await userEvent.type(screen.getByRole("textbox", { name: "New activity" }), "Call Jane");

  rerender(bar({ state: "loading" }));
  expect(screen.queryByRole("textbox", { name: "New activity" })).not.toBeInTheDocument();
  rerender(bar({ state: "failed", tryAgain: vi.fn() }));
  rerender(bar(null));

  expect(screen.getByRole("textbox", { name: "New activity" })).toHaveValue("Call Jane");
});

it("shows that the activity is loading instead of an old copy of it", () => {
  show({ state: "loading" });
  expect(screen.getByRole("status", { name: "Loading the activity" })).toBeInTheDocument();
  expect(screen.queryByText(/Editing/)).not.toBeInTheDocument();
});

it("opens the editor once the activity is there", () => {
  show({ state: "ready", activity: { id: "a1", subject: "Intro call" } as never });
  expect(screen.getByText("Editing Intro call")).toBeInTheDocument();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

it("offers another try or a way out when the activity could not be loaded", async () => {
  const tryAgain = vi.fn();
  show({ state: "failed", tryAgain });
  expect(screen.getByRole("alert")).toHaveTextContent("The activity could not be loaded.");

  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

  expect(tryAgain).toHaveBeenCalledOnce();
  expect(onEditCancel).toHaveBeenCalledOnce();
});
