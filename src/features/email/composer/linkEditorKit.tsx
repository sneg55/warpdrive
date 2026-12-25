import { fireEvent, render, waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/react";
import { act } from "react";
import { expect, vi } from "vitest";
import { RichTextBody } from "./RichTextBody";

export const LINK_URL = "https://crm.test/book/abc_DEF-123";
export const onChange = vi.fn<(html: string) => void>();

export async function editorWith(html: string) {
  const view = render(<RichTextBody html={html} onChange={onChange} />);
  const surface = await waitFor(() => {
    const found = document.querySelector<HTMLElement & { editor?: Editor }>(".ProseMirror");
    expect(found?.editor).toBeDefined();
    return found as HTMLElement & { editor: Editor };
  });
  const insert = (text: string, seq = 1) =>
    view.rerender(
      <RichTextBody html={html} onChange={onChange} insertToken={{ text, href: LINK_URL, seq }} />,
    );
  return { editor: surface.editor, insert };
}

export function placeCursor(editor: Editor, at: number | { from: number; to: number }): void {
  fireEvent.focus(editor.view.dom);
  act(() => void editor.commands.setTextSelection(at));
}

export function body(): HTMLElement {
  const holder = document.createElement("div");
  holder.innerHTML = onChange.mock.calls.at(-1)?.[0] ?? "";
  return holder;
}
