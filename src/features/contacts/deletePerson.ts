import { and, eq, isNull } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { persons } from "@/db/schema";
import { can } from "@/features/permissions/can";
import { canSee } from "@/features/permissions/canSee";
import { permDenied } from "@/features/permissions/denial";
import { deleteKeepingMeetings } from "@/features/scheduling/deleteKeepingMeetings";
import { err, ok, type Result } from "@/types/result";
import { type ContactActor, toVisibleRecord } from "./personsRepo";

export async function deletePerson(
  db: Db,
  actor: ContactActor,
  id: string,
  signal: AbortSignal,
): Promise<Result<{ id: string }, AppError>> {
  signal.throwIfAborted();

  return db.transaction(async (tx) => {
    signal.throwIfAborted();

    const [current] = await tx
      .select()
      .from(persons)
      .where(and(eq(persons.id, id), isNull(persons.deletedAt)));

    if (current === undefined || canSee(actor, toVisibleRecord(current)) === false) {
      return err(new AppError(ERROR_IDS.CONTACT_NOT_FOUND, "not found", { id }));
    }
    if (!can(actor, "contact.delete", toVisibleRecord(current))) {
      return err(permDenied(actor, "contact.delete", toVisibleRecord(current), { id }));
    }

    const markDeleted = async () => {
      const [row] = await tx
        .update(persons)
        .set({ deletedAt: new Date() })
        .where(and(eq(persons.id, id), isNull(persons.deletedAt)))
        .returning({ id: persons.id });
      return row === undefined
        ? err(new AppError(ERROR_IDS.DB_INSERT_FAILED, "delete returned no rows", {}))
        : ok(row);
    };
    return deleteKeepingMeetings(tx, { kind: "person", id }, markDeleted, signal);
  });
}
