import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import {
  CORE_MIGRATIONS_TABLE,
  EXTENSION_MIGRATIONS_TABLE,
  MIGRATIONS_SCHEMA,
} from "@/constants/migrations";
import { ok, type Result } from "@/types/result";
import { type MigrationJournals, planLedgerSplit, writeLedgerSplit } from "./interleavedLedger";
import { readExtensionJournal, readJournal } from "./migrationJournal";
import { checkLedger, type Ledgers, readLedger } from "./migrationLedger";

export interface MigrationFolders {
  core: string;
  extension: string;
}

export interface LedgerMigrationSummary {
  splitInterleavedLedger: boolean;
}

function checkLedgers(ledgers: Ledgers, journals: MigrationJournals): Result<null, string> {
  const core = checkLedger(CORE_MIGRATIONS_TABLE, ledgers.core, journals.core);
  if (!core.ok) return core;
  return checkLedger(EXTENSION_MIGRATIONS_TABLE, ledgers.extension, journals.extension);
}

export async function migrateLedgers(
  db: NodePgDatabase<Record<string, unknown>>,
  folders: MigrationFolders,
  signal: AbortSignal,
): Promise<Result<LedgerMigrationSummary, string>> {
  signal.throwIfAborted();
  const extension = readExtensionJournal(folders.extension);
  if (!extension.ok) return extension;
  if (extension.value.length === 0) {
    await migrate(db, { migrationsFolder: folders.core });
    return ok({ splitInterleavedLedger: false });
  }

  const core = readJournal(folders.core);
  if (!core.ok) return core;
  const journals = { core: core.value, extension: extension.value };
  const ledgers = {
    core: await readLedger(db, CORE_MIGRATIONS_TABLE, signal),
    extension: await readLedger(db, EXTENSION_MIGRATIONS_TABLE, signal),
  };
  const split = planLedgerSplit(folders.extension, ledgers, journals);
  if (!split.ok) return split;
  const checked = checkLedgers(split.value ?? ledgers, journals);
  if (!checked.ok) return checked;
  if (split.value !== null) await writeLedgerSplit(db, split.value, signal);

  signal.throwIfAborted();
  await migrate(db, { migrationsFolder: folders.core });
  signal.throwIfAborted();
  await migrate(db, {
    migrationsFolder: folders.extension,
    migrationsTable: EXTENSION_MIGRATIONS_TABLE,
    migrationsSchema: MIGRATIONS_SCHEMA,
  });
  return ok({ splitInterleavedLedger: split.value !== null });
}
