import type { Db } from "@/db/client";
import { canActorAccessParent } from "@/features/files/fileAuthz";
import { hydrateActor } from "@/server/hydrateActor";

export async function messageReaders(
  db: Db,
  userIds: readonly string[],
  messageId: string,
  signal: AbortSignal,
): Promise<string[]> {
  const readers: string[] = [];
  for (const userId of userIds) {
    const user = await hydrateActor(db, userId, signal);
    if (user === null) continue;
    if (await canActorAccessParent(db, user, "email_message", messageId, signal)) {
      readers.push(userId);
    }
  }
  return readers;
}
