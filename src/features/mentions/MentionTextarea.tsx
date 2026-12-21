"use client";
import type React from "react";
import { useId, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { Popover, PopoverAnchor } from "@/components/ui/Popover";
import { Textarea } from "@/components/ui/Textarea";
import {
  activeMentionQuery,
  bodyFromDraft,
  draftFromBody,
  editDraft,
  insertMention,
  type MentionUser,
} from "./draft";
import { MentionSuggestions, type MentionSuggestionsHandle } from "./MentionSuggestions";

type TextareaProps = Omit<
  React.ComponentPropsWithoutRef<"textarea">,
  "value" | "defaultValue" | "onChange" | "onSelect" | "onKeyDown" | "onBlur"
>;

export function MentionTextarea({
  ref,
  value,
  onValueChange,
  ...props
}: TextareaProps & {
  ref?: React.Ref<HTMLTextAreaElement | null>;
  value: string;
  onValueChange: (body: string) => void;
}): React.ReactNode {
  const listId = useId();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const suggestionsRef = useRef<MentionSuggestionsHandle>(null);
  const pendingCaret = useRef<number | null>(null);
  const [caret, setCaret] = useState<number | null>(null);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [activeOptionId, setActiveOptionId] = useState<string | undefined>(undefined);
  useImperativeHandle<HTMLTextAreaElement | null, HTMLTextAreaElement | null>(
    ref,
    () => inputRef.current,
  );

  const draft = draftFromBody(value);
  const found = caret === null ? null : activeMentionQuery(draft, caret);
  const query = found !== null && found.start !== dismissedAt ? found : null;

  useLayoutEffect(() => {
    if (pendingCaret.current === null) return;
    inputRef.current?.setSelectionRange(pendingCaret.current, pendingCaret.current);
    pendingCaret.current = null;
  });

  function trackCaret(el: HTMLTextAreaElement): void {
    const next = el.selectionStart === el.selectionEnd ? el.selectionStart : null;
    setCaret(next);
    if (next === null || activeMentionQuery(draftFromBody(value), next)?.start !== dismissedAt) {
      setDismissedAt(null);
    }
  }

  function pick(user: MentionUser): void {
    if (query === null) return;
    const inserted = insertMention(draft, query, user);
    pendingCaret.current = inserted.caret;
    setCaret(inserted.caret);
    onValueChange(bodyFromDraft(inserted.draft));
    inputRef.current?.focus();
  }

  return (
    <Popover
      open={query !== null}
      onOpenChange={(open) => {
        if (!open) setDismissedAt(query?.start ?? null);
      }}
    >
      <PopoverAnchor asChild>
        <Textarea
          {...props}
          ref={inputRef}
          value={draft.text}
          aria-autocomplete="list"
          aria-controls={activeOptionId === undefined ? undefined : listId}
          aria-activedescendant={activeOptionId}
          onChange={(e) => {
            const at = e.target.selectionStart;
            setCaret(at);
            onValueChange(bodyFromDraft(editDraft(draft, e.target.value, at)));
          }}
          onBlur={() => setCaret(null)}
          onSelect={(e) => trackCaret(e.currentTarget)}
          onKeyDown={(e) => {
            const modified = e.shiftKey || e.metaKey || e.ctrlKey || e.altKey;
            if (query === null || modified || e.nativeEvent.isComposing) return;
            if (suggestionsRef.current?.handleKey(e.key) === true) e.preventDefault();
          }}
        />
      </PopoverAnchor>
      {query !== null && (
        <MentionSuggestions
          ref={suggestionsRef}
          listId={listId}
          query={query.query}
          onPick={pick}
          onActiveOptionChange={setActiveOptionId}
        />
      )}
    </Popover>
  );
}
