"use client";

import { EditorContent, useEditor } from "@tiptap/react";
import { useEffect, useRef } from "react";
import { MASK_CLASS } from "@/features/observability/replayMasking";
import { cn } from "@/lib/utils";
import { sanitizeAuthorHtml } from "../sanitizeHtml";
import type { InsertToken } from "./composer.types";
import { FormatToolbar } from "./FormatToolbar";
import { insertLink } from "./insertLink";
import { richTextExtensions } from "./richText.extensions";

interface RichTextBodyProps {
  html: string;
  onChange: (html: string) => void;
  onReady?: (html: string) => void;
  insertToken?: InsertToken;
  contentClassName?: string;
  frameClassName?: string;
  grow?: boolean;
  transformPastedHTML?: (html: string) => string;
}

export function RichTextBody({
  html,
  onChange,
  onReady,
  insertToken,
  contentClassName,
  frameClassName,
  grow = false,
  transformPastedHTML,
}: RichTextBodyProps): React.ReactNode {
  const lastEmittedRef = useRef<string>("");
  const cursorPlacedRef = useRef(false);
  const emittedBeforeRef = useRef(false);

  function emit(raw: string): void {
    const sanitized = sanitizeAuthorHtml(raw);
    lastEmittedRef.current = sanitized;
    if (!emittedBeforeRef.current) onReady?.(sanitized);
    emittedBeforeRef.current = true;
    onChange(sanitized);
  }

  const editor = useEditor({
    onFocus() {
      cursorPlacedRef.current = true;
    },
    immediatelyRender: false,
    extensions: richTextExtensions,
    content: html,
    editorProps: transformPastedHTML === undefined ? {} : { transformPastedHTML },
    onUpdate({ editor: e }) {
      emit(e.getHTML());
    },
    onCreate({ editor: e }) {
      emit(e.getHTML());
    },
  });

  useEffect(() => {
    if (editor === null || editor.isDestroyed) return;
    if (html === lastEmittedRef.current) return;
    if (html === "") {
      editor.commands.clearContent(true);
    } else {
      editor.commands.setContent(html);
    }
    cursorPlacedRef.current = editor.isFocused;
  }, [html, editor]);

  useEffect(() => {
    if (insertToken === undefined || insertToken.text === "") return;
    if (editor === null || editor.isDestroyed) return;
    const { text, href } = insertToken;
    if (href === undefined) editor.commands.insertContent({ type: "text", text });
    else {
      insertLink(editor, { text, href, cursorPlaced: cursorPlacedRef.current });
      cursorPlacedRef.current = true;
    }
  }, [insertToken, editor]);

  return (
    <div
      className={cn(
        "flex flex-col",
        MASK_CLASS,
        "ph-no-capture",
        grow && "min-h-0 flex-1",
        frameClassName ?? "border-b border-border",
      )}
    >
      <EditorContent
        editor={editor}
        className={cn(
          "min-h-24 px-2 py-2 text-sm [&_.ProseMirror]:outline-none [&_.ProseMirror]:min-h-24",
          "[&_.ProseMirror_a]:text-link [&_.ProseMirror_a]:underline [&_.ProseMirror_a]:cursor-pointer",
          grow && "min-h-0 flex-1 overflow-y-auto [&_.ProseMirror]:min-h-full",
          contentClassName,
        )}
      />
      {editor !== null && <FormatToolbar editor={editor} />}
    </div>
  );
}
