"use client";
import type React from "react";
import { useEffect, useImperativeHandle, useState } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { PopoverContent } from "@/components/ui/Popover";
import { trpc } from "@/lib/trpc-client";
import { cn } from "@/lib/utils";
import { type MentionUser, matchMentionUsers } from "./draft";

const USERS_STALE_MS = 30_000;

export interface MentionSuggestionsHandle {
  handleKey: (key: string) => boolean;
}

export function MentionSuggestions({
  ref,
  listId,
  query,
  onPick,
  onActiveOptionChange,
}: {
  ref: React.Ref<MentionSuggestionsHandle>;
  listId: string;
  query: string;
  onPick: (user: MentionUser) => void;
  onActiveOptionChange: (optionId: string | undefined) => void;
}): React.ReactNode {
  const usersQ = trpc.identity.assignableUsers.useQuery(undefined, { staleTime: USERS_STALE_MS });
  const matches = matchMentionUsers(usersQ.data ?? [], query);
  const [cursor, setCursor] = useState({ query, index: 0 });
  const index = cursor.query === query ? Math.min(cursor.index, matches.length - 1) : 0;
  const active = matches[index];
  const optionId = (user: MentionUser): string => `${listId}-${user.id}`;
  const activeOptionId = active === undefined ? undefined : optionId(active);

  useEffect(() => {
    onActiveOptionChange(activeOptionId);
    if (activeOptionId !== undefined) {
      document.getElementById(activeOptionId)?.scrollIntoView({ block: "nearest" });
    }
    return () => onActiveOptionChange(undefined);
  }, [activeOptionId, onActiveOptionChange]);

  useImperativeHandle(ref, () => ({
    handleKey: (key) => {
      if (active === undefined) return false;
      const move = (step: number): void =>
        setCursor({ query, index: (index + step + matches.length) % matches.length });
      if (key === "ArrowDown") move(1);
      else if (key === "ArrowUp") move(-1);
      else if (key === "Enter" || key === "Tab") onPick(active);
      else return false;
      return true;
    },
  }));

  if (matches.length === 0) return null;
  return (
    <PopoverContent
      id={listId}
      role="listbox"
      aria-label="Mention a user"
      onOpenAutoFocus={(e) => e.preventDefault()}
      onCloseAutoFocus={(e) => e.preventDefault()}
      className="max-h-56 min-w-56 overflow-y-auto p-1"
    >
      {matches.map((user) => (
        <button
          key={user.id}
          id={optionId(user)}
          type="button"
          role="option"
          tabIndex={-1}
          aria-selected={user === active}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onPick(user)}
          className={cn(
            "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent",
            user === active && "bg-accent",
          )}
        >
          <span aria-hidden="true" className="flex">
            <Avatar name={user.name} src={user.avatarUrl} className="h-5 w-5 text-[10px]" />
          </span>
          <span className="truncate">{user.name}</span>
        </button>
      ))}
    </PopoverContent>
  );
}
