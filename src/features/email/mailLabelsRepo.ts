import { randomUUID } from "node:crypto";
import { asc, eq, type SQL, sql } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { LabelColor } from "@/constants/labelColors";
import type { Db } from "@/db/client";
import { type MailLabelRow, mailLabels } from "@/db/schema/mailLabels";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { err, ok, type Result } from "@/types/result";

const WHITESPACE = /\s+/g;

function cleanName(name: string): string {
  return name.trim().replace(WHITESPACE, " ");
}

function sameName(a: string, b: string): boolean {
  return cleanName(a).toLowerCase() === cleanName(b).toLowerCase();
}

function notFound(id: string): AppError {
  return new AppError(ERROR_IDS.GMAIL_MAIL_LABEL_NOT_FOUND, "mail label not found", { id });
}

export async function lockMailLabelCatalog(
  tx: DbOrTx,
  mode: "exclusive" | "shared",
  signal: AbortSignal,
): Promise<void> {
  await tx.execute(
    mode === "exclusive"
      ? sql`SELECT pg_advisory_xact_lock(hashtext('mail_labels'))`
      : sql`SELECT pg_advisory_xact_lock_shared(hashtext('mail_labels'))`,
  );
  signal.throwIfAborted();
}

export function withoutLabelKey(labels: SQL, key: string): SQL {
  return sql`(
    SELECT coalesce(array_agg(applied ORDER BY ord), '{}')
    FROM unnest(${labels}) WITH ORDINALITY AS u(applied, ord)
    WHERE lower(applied) <> lower(${key})
  )`;
}

export function hasLabelKey(labels: SQL, key: string): SQL {
  return sql`EXISTS (
    SELECT 1 FROM unnest(${labels}) AS applied WHERE lower(applied) = lower(${key})
  )`;
}

export async function listMailLabels(db: DbOrTx, signal: AbortSignal): Promise<MailLabelRow[]> {
  signal.throwIfAborted();
  return db.select().from(mailLabels).orderBy(asc(mailLabels.order), asc(mailLabels.name));
}

export async function findUnknownMailLabelKeys(
  db: DbOrTx,
  keys: string[],
  signal: AbortSignal,
): Promise<string[]> {
  signal.throwIfAborted();
  if (keys.length === 0) return [];
  const rows = await db.select({ key: mailLabels.key }).from(mailLabels);
  const known = new Set(rows.map((r) => r.key.toLowerCase()));
  return keys.filter((k) => !known.has(k.toLowerCase()));
}

export async function createMailLabel(
  db: Db,
  input: { name: string; color: LabelColor },
  signal: AbortSignal,
): Promise<Result<MailLabelRow, AppError>> {
  signal.throwIfAborted();
  return db.transaction(async (tx) => {
    await lockMailLabelCatalog(tx, "exclusive", signal);
    const catalog = await listMailLabels(tx, signal);
    const existing = catalog.find((label) => sameName(label.name, input.name));
    if (existing !== undefined) return ok(existing);

    const [created] = await tx
      .insert(mailLabels)
      .values({
        key: `label_${randomUUID()}`,
        name: cleanName(input.name),
        color: input.color,
        order: Math.max(-1, ...catalog.map((label) => label.order)) + 1,
      })
      .returning();
    signal.throwIfAborted();
    if (created === undefined) {
      return err(
        new AppError(ERROR_IDS.DB_INSERT_FAILED, "mail label insert returned no rows", {}),
      );
    }
    return ok(created);
  });
}

export async function updateMailLabel(
  db: Db,
  input: { id: string; name: string; color: LabelColor },
  signal: AbortSignal,
): Promise<Result<MailLabelRow, AppError>> {
  signal.throwIfAborted();
  return db.transaction(async (tx) => {
    await lockMailLabelCatalog(tx, "exclusive", signal);
    const catalog = await listMailLabels(tx, signal);
    if (catalog.some((label) => label.id !== input.id && sameName(label.name, input.name))) {
      return err(
        new AppError(ERROR_IDS.GMAIL_MAIL_LABEL_NAME_TAKEN, "mail label name is taken", {
          id: input.id,
        }),
      );
    }
    const [updated] = await tx
      .update(mailLabels)
      .set({ name: cleanName(input.name), color: input.color })
      .where(eq(mailLabels.id, input.id))
      .returning();
    signal.throwIfAborted();
    return updated === undefined ? err(notFound(input.id)) : ok(updated);
  });
}

export async function countMailLabelThreads(
  db: Db,
  id: string,
  signal: AbortSignal,
): Promise<number> {
  signal.throwIfAborted();
  const { rows } = await db.execute(sql`
    SELECT count(*)::int AS threads
    FROM email_threads t JOIN mail_labels m ON m.id = ${id}
    WHERE EXISTS (SELECT 1 FROM unnest(t.labels) AS applied WHERE lower(applied) = lower(m.key))
  `);
  signal.throwIfAborted();
  return (rows[0] as { threads: number }).threads;
}

export async function deleteMailLabel(
  db: Db,
  id: string,
  signal: AbortSignal,
): Promise<Result<{ id: string }, AppError>> {
  signal.throwIfAborted();
  return db.transaction(async (tx) => {
    await lockMailLabelCatalog(tx, "exclusive", signal);
    const [deleted] = await tx
      .delete(mailLabels)
      .where(eq(mailLabels.id, id))
      .returning({ key: mailLabels.key });
    signal.throwIfAborted();
    if (deleted === undefined) return err(notFound(id));
    await tx.execute(sql`
      UPDATE email_threads SET labels = ${withoutLabelKey(sql`labels`, deleted.key)}
      WHERE ${hasLabelKey(sql`labels`, deleted.key)}
    `);
    signal.throwIfAborted();
    return ok({ id });
  });
}
