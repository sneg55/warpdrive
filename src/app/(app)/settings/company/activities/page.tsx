import type { ReactNode } from "react";
import { PERMISSION_FLAGS } from "@/constants/permissionFlags";
import { STRINGS } from "@/constants/strings";
import { db } from "@/db/client";
import { listTypes } from "@/features/activities/typesRepo";
import { isSchedulerOn } from "@/features/scheduling/companySwitch";
import { createContext } from "@/server/trpc/context";
import { ActivityTypesClient } from "./ActivityTypesClient";
import { SchedulerSwitch } from "./SchedulerSwitch";

export const metadata = { title: STRINGS.settings.activities };

export default async function ActivitiesPage(): Promise<ReactNode> {
  const { actor } = await createContext();
  if (actor === null || (actor.type !== "admin" && !actor.flags.has(PERMISSION_FLAGS.MANAGE))) {
    return <p className="text-sm text-destructive">{STRINGS.settings.requiresAdmin}</p>;
  }

  const signal = AbortSignal.timeout(5000);
  const [rows, schedulerOn] = await Promise.all([
    listTypes(db, { activeOnly: false }, signal),
    isSchedulerOn(db, signal),
  ]);
  const serializable = rows.map((t) => ({
    id: t.id,
    key: t.key,
    name: t.name,
    icon: t.icon,
    isSystem: t.isSystem,
    active: t.archivedAt === null,
  }));
  return (
    <div className="space-y-4">
      <ActivityTypesClient rows={serializable} />
      <SchedulerSwitch enabled={schedulerOn} />
    </div>
  );
}
