import { existsSync } from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { z } from "zod";
import {
  CORE_MIGRATIONS_TABLE,
  EXTENSION_MIGRATIONS_TABLE,
  INTERLEAVED_LEDGER_FILE,
} from "@/constants/migrations";
import { err, ok, type Result } from "@/types/result";
import { type JournalMigration, readJsonFile } from "./migrationJournal";
import {
  checkAppliedSql,
  type LedgerDb,
  type LedgerRow,
  type Ledgers,
  ledgerTable,
} from "./migrationLedger";

const interleavedLedgerSchema = z.object({
  coreThrough: z.string(),
  entries: z.array(z.object({ tag: z.string(), when: z.number(), hash: z.string() })),
});

type InterleavedLedger = z.infer<typeof interleavedLedgerSchema>;

export interface MigrationJournals {
  core: JournalMigration[];
  extension: JournalMigration[];
}

function readInterleavedLedger(extensionFolder: string): Result<InterleavedLedger | null, string> {
  const file = path.join(extensionFolder, INTERLEAVED_LEDGER_FILE);
  if (!existsSync(file)) return ok(null);
  return readJsonFile(file, interleavedLedgerSchema);
}

const rowKey = (row: LedgerRow) => `${row.when}:${row.hash}`;

function compareToInterleaved(rows: LedgerRow[], listed: JournalMigration[]): Result<null, string> {
  const applied = new Map<string, number>();
  for (const key of rows.map(rowKey)) applied.set(key, (applied.get(key) ?? 0) + 1);
  const expected = new Set(listed.map(rowKey));
  const missing = listed.filter((m) => !applied.has(rowKey(m))).map((m) => m.tag);
  const unlisted = rows.filter((row) => !expected.has(rowKey(row))).map((row) => row.when);
  const repeated = listed.filter((m) => (applied.get(rowKey(m)) ?? 0) > 1).map((m) => m.when);
  if (missing.length + unlisted.length + repeated.length === 0) return ok(null);
  return err(
    `${CORE_MIGRATIONS_TABLE} does not match ${INTERLEAVED_LEDGER_FILE}, so it was not split. ` +
      `Not applied as listed: ${missing.join(", ") || "none"}. ` +
      `Applied but not listed: ${unlisted.join(", ") || "none"}. ` +
      `Recorded more than once: ${repeated.join(", ") || "none"}`,
  );
}

export function planLedgerSplit(
  extensionFolder: string,
  ledgers: Ledgers,
  { core, extension }: MigrationJournals,
): Result<Ledgers | null, string> {
  const read = readInterleavedLedger(extensionFolder);
  if (!read.ok) return read;
  const interleaved = read.value;
  if (interleaved === null) return ok(null);

  const coreWhens = new Set(core.map((m) => m.when));
  const interleavedOnly = new Set(
    interleaved.entries.map((m) => m.when).filter((when) => !coreWhens.has(when)),
  );
  if (!ledgers.core.some((row) => interleavedOnly.has(row.when))) return ok(null);

  if (ledgers.extension.length > 0) {
    return err(
      `the migration ledger is partly split: ${EXTENSION_MIGRATIONS_TABLE} has rows while ` +
        `${CORE_MIGRATIONS_TABLE} still holds interleaved ones`,
    );
  }
  const compared = compareToInterleaved(ledgers.core, interleaved.entries);
  if (!compared.ok) return compared;
  const unedited = checkAppliedSql(CORE_MIGRATIONS_TABLE, ledgers.core, [...core, ...extension]);
  if (!unedited.ok) return unedited;

  const coreEnd = core.findIndex((m) => m.tag === interleaved.coreThrough);
  if (coreEnd === -1) {
    return err(`coreThrough is not a core migration: ${interleaved.coreThrough}`);
  }
  const extensionKeys = new Set(extension.map(rowKey));
  return ok({
    core: core.slice(0, coreEnd + 1),
    extension: ledgers.core.filter((row) => extensionKeys.has(rowKey(row))),
  });
}

async function insertRows(
  db: LedgerDb,
  table: string,
  rows: LedgerRow[],
  signal: AbortSignal,
): Promise<void> {
  for (const { hash, when } of rows) {
    signal.throwIfAborted();
    await db.execute(
      sql`insert into ${ledgerTable(table)} (hash, created_at) values (${hash}, ${when})`,
    );
  }
  signal.throwIfAborted();
}

export async function writeLedgerSplit(
  db: NodePgDatabase<Record<string, unknown>>,
  split: Ledgers,
  signal: AbortSignal,
): Promise<void> {
  signal.throwIfAborted();
  await db.transaction(async (tx) => {
    await tx.execute(
      sql`create table if not exists ${ledgerTable(EXTENSION_MIGRATIONS_TABLE)}
          (id serial primary key, hash text not null, created_at bigint)`,
    );
    await tx.execute(sql`delete from ${ledgerTable(CORE_MIGRATIONS_TABLE)}`);
    await insertRows(tx, CORE_MIGRATIONS_TABLE, split.core, signal);
    await insertRows(tx, EXTENSION_MIGRATIONS_TABLE, split.extension, signal);
  });
}
