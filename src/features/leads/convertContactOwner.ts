import { and, eq, isNull } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type * as schema from "@/db/schema";
import { persons } from "@/db/schema/persons";

type Db = NodePgDatabase<typeof schema>;

export async function handLeadOwnersContactToConverter(
  db: Db,
  input: { personId: string; leadOwnerId: string; converterId: string; signal: AbortSignal },
): Promise<void> {
  if (input.leadOwnerId === input.converterId) return;
  await db
    .update(persons)
    .set({ ownerId: input.converterId })
    .where(
      and(
        eq(persons.id, input.personId),
        eq(persons.ownerId, input.leadOwnerId),
        isNull(persons.deletedAt),
      ),
    );
  input.signal.throwIfAborted();
}
