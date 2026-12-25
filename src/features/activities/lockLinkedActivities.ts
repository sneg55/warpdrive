import { asc, eq } from "drizzle-orm";
import { activities } from "@/db/schema";
import type { DbOrTx } from "@/server/realtime/channelVersions";

const LINK_COLUMN = {
  deal: activities.dealId,
  person: activities.personId,
  organization: activities.orgId,
} as const;

export async function lockLinkedActivities(
  tx: DbOrTx,
  record: { kind: keyof typeof LINK_COLUMN; id: string },
  signal: AbortSignal,
): Promise<void> {
  signal.throwIfAborted();
  await tx
    .select({ id: activities.id })
    .from(activities)
    .where(eq(LINK_COLUMN[record.kind], record.id))
    .orderBy(asc(activities.id))
    .for("update");
  signal.throwIfAborted();
}
