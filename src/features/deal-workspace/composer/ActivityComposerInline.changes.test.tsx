// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import type { EditableActivity } from "@/features/activities/getForEdit";

const { editActivityAction } = vi.hoisted(() => ({
  editActivityAction: vi.fn<(input: Record<string, unknown>) => Promise<{ ok: true }>>(() =>
    Promise.resolve({ ok: true }),
  ),
}));
vi.mock("@/features/activities/actions", () => ({
  createActivityAction: vi.fn(),
  editActivityAction,
}));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("@/features/email/composer/RichTextBodyLazy", async () => ({
  RichTextBody: (await import("@/features/email/composer/RichTextBody")).RichTextBody,
}));
vi.mock("@/lib/trpc-client", () => {
  const answer = (data: unknown) => ({ useQuery: () => ({ data }) });
  const invalidate = () => Promise.resolve();
  return {
    trpc: {
      useUtils: () => ({ activities: { dayLoad: { invalidate }, listRows: { invalidate } } }),
      activities: {
        listTypes: answer([{ id: "t1", key: "meeting", name: "Meeting" }]),
        availability: answer({ busy: false }),
        dayLoad: answer(undefined),
      },
      identity: { assignableUsers: answer([{ id: "u1", name: "Me" }]) },
      contacts: { listPeopleForOrg: answer([]) },
    },
  };
});

import { ActivityComposerInline } from "./ActivityComposerInline";

beforeAll(() => {
  const rect = new DOMRect(0, 0, 0, 0);
  const rects = Object.assign([], { item: () => null });
  for (const proto of [Text.prototype, Element.prototype, Range.prototype]) {
    Object.defineProperty(proto, "getClientRects", { value: () => rects, configurable: true });
    Object.defineProperty(proto, "getBoundingClientRect", {
      value: () => rect,
      configurable: true,
    });
  }
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const TEN: EditableActivity = {
  id: "act-1",
  typeId: "t1",
  subject: "Intro call with Jane",
  priority: null,
  dueAt: "2026-08-01T10:00:00.000Z",
  allDay: false,
  endAt: null,
  durationMinutes: 30,
  location: null,
  note: "Jane Doe<br>jane@example.com",
  videoCallUrl: null,
  assigneeId: "u1",
  done: false,
  dealId: "d1",
  personId: null,
  orgId: null,
  guestPersonIds: [],
  participantUserIds: [],
  dealTitle: null,
  personName: null,
  orgName: null,
};
const FOURTEEN = { ...TEN, dueAt: "2026-08-01T14:00:00.000Z" };

const onCreated = vi.fn();
const onCancel = vi.fn();
const composer = (editing: EditableActivity) => (
  <ActivityComposerInline
    dealId="d1"
    personId={null}
    orgId={null}
    onCreated={onCreated}
    onCancel={onCancel}
    editing={editing}
  />
);

async function noteEditor(): Promise<Editor> {
  return waitFor(() => {
    const surface = document.querySelector<HTMLElement & { editor?: Editor }>(".ProseMirror");
    if (surface?.editor === undefined) throw new DOMException("no editor yet");
    return surface.editor;
  });
}
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));

it("closes without a request when nothing changed, although the editor rewrote the note", async () => {
  render(composer(TEN));
  await noteEditor();

  save();

  await waitFor(() => expect(onCancel).toHaveBeenCalledOnce());
  expect(editActivityAction).not.toHaveBeenCalled();
  expect(onCreated).not.toHaveBeenCalled();
});

it.each([
  ["a list", "<p>Bring</p><ul><li><p>Slides</p></li></ul>"],
  ["a quote", "<blockquote><p>See you there</p></blockquote>"],
  ["a code block", "<pre><code>npm start</code></pre>"],
  ["a heading", "<p>Plan</p><h2>Agenda</h2>"],
])("does not send an untouched note that ends in %s", async (_, note) => {
  render(composer({ ...TEN, note }));
  await noteEditor();
  fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "Renamed" } });

  save();

  await waitFor(() => expect(editActivityAction).toHaveBeenCalledOnce());
  expect(editActivityAction.mock.calls[0]?.[0]).toEqual({ id: "act-1", subject: "Renamed" });
});

it("still sends a note typed after the editor added its own last line", async () => {
  render(composer({ ...TEN, note: "<ul><li><p>Slides</p></li></ul>" }));
  const note = await noteEditor();
  act(() => void note.commands.insertContentAt(note.state.doc.content.size, "Bring them"));

  save();

  await waitFor(() => expect(editActivityAction).toHaveBeenCalledOnce());
  expect(editActivityAction.mock.calls[0]?.[0]).toHaveProperty(
    "note",
    expect.stringContaining("Bring them"),
  );
});

it("compares with what it was opened with, not with a row read again since", async () => {
  const { rerender } = render(composer(TEN));
  const note = await noteEditor();
  rerender(composer(FOURTEEN));
  act(() => void note.commands.setContent("<p>Bring slides</p>", { emitUpdate: true }));

  save();

  await waitFor(() => expect(editActivityAction).toHaveBeenCalledOnce());
  expect(editActivityAction.mock.calls[0]?.[0]).toEqual({
    id: "act-1",
    note: "<p>Bring slides</p>",
  });
});
