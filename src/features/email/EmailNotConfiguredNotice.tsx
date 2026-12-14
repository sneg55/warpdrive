import Link from "next/link";
import type React from "react";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { EmptyState } from "@/components/ui/EmptyState";
import { STRINGS } from "@/constants/strings";
import { cn } from "@/lib/utils";

export function EmailNotConfiguredNotice(): React.ReactNode {
  return (
    <div className="flex h-full items-center justify-center">
      <EmptyState
        title={STRINGS.inbox.notConfiguredTitle}
        body={STRINGS.inbox.notConfiguredBody}
        action={
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Link
              href="/settings/email-sync"
              className={cn(buttonVariants({ variant: "default", size: "md" }))}
            >
              {STRINGS.inbox.configureEmailSync}
            </Link>
            <Link
              href="/settings/team-mailboxes"
              className={cn(buttonVariants({ variant: "outline", size: "md" }))}
            >
              {STRINGS.inbox.configureTeamMailboxes}
            </Link>
          </div>
        }
      />
    </div>
  );
}
