import { and, eq } from "drizzle-orm";
import { users } from "@/db/schema/identity";
import type { DbOrTx } from "@/server/realtime/channelVersions";

export async function lockActiveUser(tx: DbOrTx, userId: string): Promise<boolean> {
  const rows = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.isActive, true)))
    .for("share");
  return rows.length > 0;
}
