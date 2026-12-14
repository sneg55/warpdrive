import { redirect } from "next/navigation";
import type React from "react";
import { db } from "@/db/client";
import { listActorMailboxes } from "@/features/email/actorMailboxes";
import { listXAccountsForActor } from "@/features/x-dms/reads";
import { isXDmsEnabled } from "@/features/x-dms/settings";
import { createContext } from "@/server/trpc/context";
import { InboxShell } from "./InboxShell";

export default async function InboxLayout({
  children,
}: {
  children: React.ReactNode;
}): Promise<React.ReactNode> {
  const ctx = await createContext();
  if (ctx.actor === null) {
    redirect("/login");
  }
  const signal = AbortSignal.timeout(8000);
  const [mailbox, xAccounts] = await Promise.all([
    listActorMailboxes(db, ctx.actor.id, signal),
    isXDmsEnabled() ? listXAccountsForActor(db, ctx.actor.id, signal) : Promise.resolve([]),
  ]);
  return (
    <InboxShell
      newEmailEnabled={mailbox.some((choice) => choice.status === "connected")}
      mailboxConfigured={mailbox.length > 0}
      xAccountsConfigured={xAccounts.length > 0}
    >
      {children}
    </InboxShell>
  );
}
