import { and, eq, isNull } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { schedulingLinks } from "@/db/schema";
import type { SchedulingLink } from "@/db/schema/scheduling";
import { assertTypeActive } from "@/features/activities/activityUpdate";
import { getPreferences } from "@/features/identity/preferencesRepo";
import { can } from "@/features/permissions/can";
import { permDenied } from "@/features/permissions/denial";
import type { PermSetUser } from "@/features/permissions/effective";
import { resolveTimeZone } from "@/lib/localDayRange";
import { err, ok, type Result } from "@/types/result";
import { readCalendarConnection } from "./google/connect";
import { linkColumns } from "./linkColumns";
import {
  inviteeFieldsSchema,
  type LinkInput,
  linkInput,
  offeredStartsSchema,
  type ParsedLinkInput,
  weeklyHoursSchema,
} from "./schemas";
import { insertShare, plainShareOf, urlOfShare } from "./shareTokens";
import { parseColumn } from "./slots";

type SharedLink = SchedulingLink & { url: string };

function invalid(context: Record<string, unknown>) {
  return err(new AppError(ERROR_IDS.SCHED_INPUT_INVALID, "invalid scheduling link", context));
}

function linkNotFound(linkId: string) {
  return err(new AppError(ERROR_IDS.SCHED_LINK_NOT_FOUND, "link not found", { linkId }));
}

export const ownedBy = (ownerId: string) =>
  and(eq(schedulingLinks.ownerId, ownerId), isNull(schedulingLinks.deletedAt));

const ownedLink = (ownerId: string, id: string) =>
  and(eq(schedulingLinks.id, id), ownedBy(ownerId));

export async function findOwnedLink(
  db: Db,
  ownerId: string,
  id: string,
  signal: AbortSignal,
): Promise<Result<SchedulingLink, AppError>> {
  signal.throwIfAborted();
  const [row] = await db.select().from(schedulingLinks).where(ownedLink(ownerId, id));
  signal.throwIfAborted();
  return row === undefined ? linkNotFound(id) : ok(row);
}

async function prepareColumns(
  db: Db,
  ownerId: string,
  input: ParsedLinkInput,
  keptStarts: string[],
  signal: AbortSignal,
) {
  if (input.kind === "specific") {
    const kept = new Set(keptStarts.map((start) => new Date(start).toISOString()));
    const past = input.offeredStarts.filter((s) => !kept.has(s) && Date.parse(s) <= Date.now());
    if (past.length > 0) return invalid({ past });
  }
  const type = await assertTypeActive(db, input.activityTypeId, signal);
  if (!type.ok) return type;
  const { timezone } = await getPreferences(db, ownerId, signal);
  return ok(linkColumns(input, resolveTimeZone(timezone)));
}

export async function createLink(
  db: Db,
  actor: PermSetUser,
  input: LinkInput,
  signal: AbortSignal,
): Promise<Result<SharedLink, AppError>> {
  if (!can(actor, "activity.create")) return err(permDenied(actor, "activity.create"));
  const parsed = linkInput.safeParse(input);
  if (!parsed.success) return invalid({ issues: parsed.error.issues });
  const connection = await readCalendarConnection(db, actor.id, signal);
  if (connection.state !== "ready") {
    return err(new AppError(ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED, "calendar is not connected"));
  }
  const columns = await prepareColumns(db, actor.id, parsed.data, [], signal);
  if (!columns.ok) return columns;
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(schedulingLinks)
      .values({ ...columns.value, ownerId: actor.id })
      .returning();
    signal.throwIfAborted();
    if (row === undefined) {
      return err(new AppError(ERROR_IDS.DB_INSERT_FAILED, "link insert returned no rows"));
    }
    const url = await insertShare(tx, plainShareOf(row.id), signal);
    return ok({ ...row, url });
  });
}

export async function updateLink(
  db: Db,
  actor: PermSetUser,
  id: string,
  input: LinkInput,
  signal: AbortSignal,
): Promise<Result<SharedLink, AppError>> {
  const parsed = linkInput.safeParse(input);
  if (!parsed.success) return invalid({ issues: parsed.error.issues });
  const current = await findOwnedLink(db, actor.id, id, signal);
  if (!current.ok) return current;
  const { kind, offeredStarts } = current.value;
  if (kind !== parsed.data.kind) return invalid({ kind: parsed.data.kind });
  const kept =
    kind === "specific" ? parseColumn(offeredStartsSchema, offeredStarts, id) : ([] as string[]);
  const columns = await prepareColumns(db, actor.id, parsed.data, kept, signal);
  if (!columns.ok) return columns;
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(schedulingLinks)
      .set(columns.value)
      .where(ownedLink(actor.id, id))
      .returning();
    signal.throwIfAborted();
    if (row === undefined) return linkNotFound(id);
    return ok({ ...row, url: await urlOfShare(tx, plainShareOf(id), signal) });
  });
}

export async function deleteLink(
  db: Db,
  actor: PermSetUser,
  id: string,
  signal: AbortSignal,
): Promise<Result<{ id: string }, AppError>> {
  signal.throwIfAborted();
  const [row] = await db
    .update(schedulingLinks)
    .set({ deletedAt: new Date() })
    .where(ownedLink(actor.id, id))
    .returning({ id: schedulingLinks.id });
  return row === undefined ? linkNotFound(id) : ok(row);
}

export async function getLink(
  db: Db,
  ownerId: string,
  id: string,
  signal: AbortSignal,
): Promise<Result<SchedulingLink & { activityTypeArchived: boolean }, AppError>> {
  const found = await findOwnedLink(db, ownerId, id, signal);
  if (!found.ok) return found;
  const link = found.value;
  const type = await assertTypeActive(db, link.activityTypeId, signal);
  return ok({
    ...link,
    activityTypeArchived: !type.ok,
    inviteeFields: parseColumn(inviteeFieldsSchema, link.inviteeFields, id),
    weeklyHours:
      link.weeklyHours === null ? null : parseColumn(weeklyHoursSchema, link.weeklyHours, id),
    offeredStarts:
      link.offeredStarts === null ? null : parseColumn(offeredStartsSchema, link.offeredStarts, id),
  });
}
