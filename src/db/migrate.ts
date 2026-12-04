import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { Pool } from "pg";
import { env } from "@/config/env";
import {
  MIGRATION_INDEX_RETRY_DELAY_MS,
  MIGRATIONS_ADVISORY_LOCK_ID,
} from "@/constants/migrations";
import { syncBaseCurrency } from "@/features/settings/settingsRepo";
import { err, ok, type Result } from "@/types/result";
import { ensureSearchIndexes } from "./searchIndexes";

const MIGRATIONS_FOLDER = fileURLToPath(new URL("../../drizzle", import.meta.url));

export async function applyMigrations(
  db: NodePgDatabase<Record<string, unknown>>,
  signal?: AbortSignal,
  migrationsFolder: string = MIGRATIONS_FOLDER,
): Promise<Result<{ applied: true }, string>> {
  const pool = (db as NodePgDatabase<Record<string, unknown>> & { $client: Pool }).$client;
  try {
    signal?.throwIfAborted();
    const lockOwner = await pool.connect();
    try {
      await lockOwner.query("select pg_advisory_lock($1)", [MIGRATIONS_ADVISORY_LOCK_ID]);
      await migrate(db, { migrationsFolder });
    } finally {
      await lockOwner.query("select pg_advisory_unlock($1)", [MIGRATIONS_ADVISORY_LOCK_ID]);
      lockOwner.release();
    }
    signal?.throwIfAborted();
    const indexSignal = signal ?? new AbortController().signal;
    let indexes = await ensureSearchIndexes(db, indexSignal);
    if (!indexes.ok) {
      await sleep(MIGRATION_INDEX_RETRY_DELAY_MS, signal);
      indexes = await ensureSearchIndexes(db, indexSignal);
    }
    if (!indexes.ok) return err(indexes.error);
    return ok({ applied: true });
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") throw e;
    return err(e instanceof Error ? e.message : String(e));
  }
}

async function runMigrations(
  signal?: AbortSignal,
  migrationsFolder?: string,
): Promise<Result<{ applied: true }, string>> {
  const { db } = await import("./client");
  return applyMigrations(db, signal, migrationsFolder);
}

export async function runMigrationsCli(migrationsFolder?: string): Promise<void> {
  const { db, pool } = await import("./client");
  const result = await runMigrations(undefined, migrationsFolder);
  if (result.ok) {
    await syncBaseCurrency(db, env.BASE_CURRENCY, new AbortController().signal);
  }
  await pool.end();
  if (!result.ok) {
    console.error(`migration failed: ${result.error}`);
    process.exit(1);
  }
  console.warn("migrations applied");
  console.warn(`base currency synced to ${env.BASE_CURRENCY}`);
  process.exit(0);
}
