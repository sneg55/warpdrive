"use client";

import Link from "next/link";
import type React from "react";
import { STRINGS } from "@/constants/strings";
import { cn } from "@/lib/utils";

export type TeamMailboxLink = { id: string; displayName: string; unread: number };

const GROUP_CLASSES = "m-0 min-w-0 space-y-1 border-0 p-0";
const ITEM_CLASSES = "flex items-center rounded-md px-2.5 py-1.5 text-sm";
const SELECTED_CLASSES = "bg-primary/10 font-semibold text-foreground ring-1 ring-primary/30";
const IDLE_CLASSES = "text-foreground hover:bg-accent";

export function MailboxRailTree({
  teams,
  mailbox,
  personalSelected,
}: {
  teams: TeamMailboxLink[];
  mailbox: string | null;
  personalSelected: boolean;
}): React.ReactNode {
  return (
    <div className="mt-4 space-y-1">
      <Link
        href="/inbox"
        aria-current={personalSelected ? "page" : undefined}
        className={cn(ITEM_CLASSES, personalSelected ? SELECTED_CLASSES : IDLE_CLASSES)}
      >
        {STRINGS.inbox.personalMailbox}
      </Link>
      <fieldset className={GROUP_CLASSES}>
        <legend className="px-2.5 pt-1 text-xs font-medium text-muted-foreground">
          {STRINGS.inbox.teamMailboxes}
        </legend>
        {teams.map((team) => {
          const selected = mailbox === team.id;
          return (
            <Link
              key={team.id}
              href={`/inbox?mailbox=${team.id}`}
              aria-current={selected ? "page" : undefined}
              className={cn(ITEM_CLASSES, "ml-3", selected ? SELECTED_CLASSES : IDLE_CLASSES)}
            >
              <span className="truncate">{team.displayName}</span>
              {team.unread > 0 && (
                <span className="ml-auto rounded-full bg-primary px-1.5 text-xs text-primary-foreground tabular-nums">
                  {team.unread}
                </span>
              )}
            </Link>
          );
        })}
      </fieldset>
    </div>
  );
}
