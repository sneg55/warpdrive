import type { ReactNode } from "react";
import { PERMISSION_FLAGS } from "@/constants/permissionFlags";
import { STRINGS } from "@/constants/strings";
import { db } from "@/db/client";
import { readLostReasonPolicy } from "@/features/deals/lostReasonPolicy";
import { listLostReasons } from "@/features/settings/lostReasonsRepo";
import { createContext } from "@/server/trpc/context";
import { LostReasonsClient } from "./LostReasonsClient";

export const metadata = { title: STRINGS.settings.lostReasons };

export default async function LostReasonsPage(): Promise<ReactNode> {
  const { actor } = await createContext();
  if (actor === null || (actor.type !== "admin" && !actor.flags.has(PERMISSION_FLAGS.MANAGE))) {
    return <p className="text-sm text-destructive">{STRINGS.settings.requiresAdmin}</p>;
  }

  const signal = AbortSignal.timeout(5000);
  const [rows, policy] = await Promise.all([
    listLostReasons(db, signal),
    readLostReasonPolicy(db, signal),
  ]);
  const serializable = rows.map((r) => ({ id: r.id, name: r.name }));
  return <LostReasonsClient rows={serializable} requireLostReason={policy.enabled} />;
}
