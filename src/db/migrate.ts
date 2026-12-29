import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";
import { env } from "@/config/env";
import {
  MIGRATION_INDEX_RETRY_DELAY_MS,
  MIGRATIONS_ADVISORY_LOCK_ID,
} from "@/constants/migrations";
import { syncBaseCurrency } from "@/features/settings/settingsRepo";
import { err, ok, type Result } from "@/types/result";
import {
  type LedgerMigrationSummary,
  type MigrationFolders,
  migrateLedgers,
} from "./migrateLedgers";
import { ensureSearchIndexes } from "./searchIndexes";

const MIGRATION_FOLDERS: MigrationFolders = {
  core: fileURLToPath(new URL("../../drizzle", import.meta.url)),
  extension: fileURLToPath(new URL("../../drizzle-extension", import.meta.url)),
};

type MigrationResult = Result<LedgerMigrationSummary, string>;

export async function applyMigrations(
  db: NodePgDatabase<Record<string, unknown>>,
  signal?: AbortSignal,
  folders: MigrationFolders = MIGRATION_FOLDERS,
): Promise<MigrationResult> {
  const runSignal = signal ?? new AbortController().signal;
  const pool = (db as NodePgDatabase<Record<string, unknown>> & { $client: Pool }).$client;
  try {
    signal?.throwIfAborted();
    let migrated: MigrationResult;
    const lockOwner = await pool.connect();
    try {
      await lockOwner.query("select pg_advisory_lock($1)", [MIGRATIONS_ADVISORY_LOCK_ID]);
      migrated = await migrateLedgers(db, folders, runSignal);
    } finally {
      await lockOwner.query("select pg_advisory_unlock($1)", [MIGRATIONS_ADVISORY_LOCK_ID]);
      lockOwner.release();
    }
    if (!migrated.ok) return migrated;
    signal?.throwIfAborted();
    let indexes = await ensureSearchIndexes(db, runSignal);
    if (!indexes.ok) {
      await sleep(MIGRATION_INDEX_RETRY_DELAY_MS, signal);
      indexes = await ensureSearchIndexes(db, runSignal);
    }
    if (!indexes.ok) return err(indexes.error);
    return ok(migrated.value);
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") throw e;
    return err(e instanceof Error ? e.message : String(e));
  }
}

async function runMigrations(
  signal?: AbortSignal,
  folders?: MigrationFolders,
): Promise<MigrationResult> {
  const { db } = await import("./client");
  return applyMigrations(db, signal, folders);
}

export async function runMigrationsCli(folders?: MigrationFolders): Promise<void> {
  const { db, pool } = await import("./client");
  const result = await runMigrations(undefined, folders);
  if (result.ok) {
    await syncBaseCurrency(db, env.BASE_CURRENCY, new AbortController().signal);
  }
  await pool.end();
  if (!result.ok) {
    console.error(`migration failed: ${result.error}`);
    process.exit(1);
  }
  if (result.value.splitInterleavedLedger) {
    console.warn("migration ledger split into core and extension");
  }
  console.warn("migrations applied");
  console.warn(`base currency synced to ${env.BASE_CURRENCY}`);
  process.exit(0);
}
