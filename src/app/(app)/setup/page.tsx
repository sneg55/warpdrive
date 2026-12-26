import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { SETUP_STRINGS } from "@/constants/setupStrings";
import { db } from "@/db/client";
import { requireAdmin } from "@/features/settings/adminGate";
import { readBaseCurrency } from "@/features/settings/readBaseCurrency";
import { readMailboxStep } from "@/features/setup/mailboxStep";
import { loadSetup } from "@/features/setup/setupState";
import { SetupChecklist } from "@/features/setup/ui/SetupChecklist";
import { createContext } from "@/server/trpc/context";

export const metadata = { title: SETUP_STRINGS.title };

export default async function SetupPage(): Promise<ReactNode> {
  const { actor } = await createContext();
  if (actor === null) redirect("/login");
  const admin = requireAdmin(actor);
  if (!admin.ok) notFound();

  const signal = AbortSignal.timeout(8000);
  const [state, currency, mailbox] = await Promise.all([
    loadSetup(db, signal),
    readBaseCurrency(db, signal),
    readMailboxStep(db, admin.value.id, signal),
  ]);
  return <SetupChecklist state={state} currency={currency} mailbox={mailbox} />;
}
