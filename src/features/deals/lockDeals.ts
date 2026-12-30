import { and, inArray, isNull } from "drizzle-orm";
import { deals } from "@/db/schema/deals";
import type { DbOrTx } from "@/server/realtime/channelVersions";

export interface LockedDeal {
  id: string;
  ownerId: string;
  pipelineId: string;
  updatedAt: Date;
}

export async function lockDeals(tx: DbOrTx, dealIds: string[]): Promise<Map<string, LockedDeal>> {
  const rows = await tx
    .select({
      id: deals.id,
      ownerId: deals.ownerId,
      pipelineId: deals.pipelineId,
      updatedAt: deals.updatedAt,
    })
    .from(deals)
    .where(and(inArray(deals.id, dealIds), isNull(deals.deletedAt)))
    .orderBy(deals.id)
    .for("no key update");
  return new Map(rows.map((row) => [row.id, row]));
}
