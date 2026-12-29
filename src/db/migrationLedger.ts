import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { MIGRATIONS_SCHEMA } from "@/constants/migrations";
import { err, ok, type Result } from "@/types/result";
import type { JournalMigration } from "./migrationJournal";

export type LedgerDb = Pick<NodePgDatabase<Record<string, unknown>>, "execute">;

export interface LedgerRow {
  when: number;
  hash: string;
}

export interface Ledgers {
  core: LedgerRow[];
  extension: LedgerRow[];
}

export function ledgerTable(table: string) {
  return sql`${sql.identifier(MIGRATIONS_SCHEMA)}.${sql.identifier(table)}`;
}

export async function readLedger(
  db: LedgerDb,
  table: string,
  signal: AbortSignal,
): Promise<LedgerRow[]> {
  signal.throwIfAborted();
  const found = await db.execute(
    sql`select 1 from information_schema.tables
        where table_schema = ${MIGRATIONS_SCHEMA} and table_name = ${table}`,
  );
  signal.throwIfAborted();
  if (found.rows.length === 0) return [];
  const ledger = await db.execute<{ hash: string; created_at: string }>(
    sql`select hash, created_at from ${ledgerTable(table)} order by created_at`,
  );
  signal.throwIfAborted();
  return ledger.rows.map((row) => ({ when: Number(row.created_at), hash: row.hash }));
}

export function checkAppliedSql(
  table: string,
  rows: LedgerRow[],
  journal: JournalMigration[],
): Result<null, string> {
  const edited = journal.filter((m) =>
    rows.some((row) => row.when === m.when && row.hash !== m.hash),
  );
  if (edited.length === 0) return ok(null);
  const tags = edited.map((m) => m.tag).join(", ");
  return err(`${table} recorded different sql for migrations in this build: ${tags}`);
}

export function checkLedger(
  table: string,
  rows: LedgerRow[],
  journal: JournalMigration[],
): Result<null, string> {
  const unedited = checkAppliedSql(table, rows, journal);
  if (!unedited.ok) return unedited;
  const applied = new Set(rows.map((row) => row.when));
  const known = new Set(journal.map((m) => m.when));
  const newestApplied = Math.max(...applied);
  const newestKnown = Math.max(...known);
  const skipped = journal.filter((m) => m.when <= newestApplied && !applied.has(m.when));
  if (skipped.length > 0) {
    const tags = skipped.map((m) => m.tag).join(", ");
    return err(`${table} would skip migrations that were never applied: ${tags}`);
  }
  const unknown = [...applied].filter((when) => when < newestKnown && !known.has(when));
  if (unknown.length > 0) {
    return err(`${table} has rows that match no migration file: ${unknown.join(", ")}`);
  }
  return ok(null);
}
