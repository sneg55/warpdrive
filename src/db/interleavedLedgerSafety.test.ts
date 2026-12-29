import { sql } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { type EmptyTestDb, makeEmptyDb } from "@/test/db";
import { type MigrationFolders, migrateLedgers } from "./migrateLedgers";
import {
  applyInterleaved,
  BADGES,
  extensionLedgerExists,
  INTERLEAVED,
  ITEMS,
  ledgerRows,
  NAME,
  RESET,
  rowsFor,
  SIZE,
} from "./testing/interleavedFixtures";
import {
  makeMigrationFolders,
  sqlHash,
  writeInterleavedLedger,
  writeMigrationFolder,
} from "./testing/migrationFolders";

const LOCK_WAIT_MS = 10_000;

let h: EmptyTestDb;
let folders: MigrationFolders;

beforeEach(async () => {
  h = await makeEmptyDb();
  folders = makeMigrationFolders();
  writeMigrationFolder(folders.core, [ITEMS, NAME, SIZE]);
  writeMigrationFolder(folders.extension, [BADGES, RESET]);
  writeInterleavedLedger(folders.extension, SIZE.tag, INTERLEAVED);
  await applyInterleaved(h.db);
});

afterEach(async () => {
  await h.close();
  await h.drop();
});

test("refuses a ledger that records a migration twice", async () => {
  await h.db.execute(
    sql`insert into drizzle.__drizzle_migrations (hash, created_at)
        values (${sqlHash(RESET.sql)}, ${RESET.when})`,
  );
  const before = await ledgerRows(h.db, "__drizzle_migrations");
  const result = await migrateLedgers(h.db, folders, new AbortController().signal);
  expect(result).toEqual({ ok: false, error: expect.stringContaining("more than once: 400") });
  expect(await ledgerRows(h.db, "__drizzle_migrations")).toEqual(before);
});

test.each([
  {
    name: "the newest extension migration was edited after it ran",
    core: [ITEMS, NAME, SIZE],
    extension: [BADGES, { ...RESET, sql: "UPDATE items SET note = 'again';" }],
    reported: RESET.tag,
  },
  {
    name: "a core migration was edited after it ran",
    core: [{ ...ITEMS, sql: "CREATE TABLE items (id int);" }, NAME, SIZE],
    extension: [BADGES, RESET],
    reported: ITEMS.tag,
  },
  {
    name: "the split would leave an extension migration skipped",
    core: [ITEMS, NAME, SIZE],
    extension: [{ tag: "0000_early", when: 50, sql: "SELECT 1;" }, BADGES, RESET],
    reported: "0000_early",
  },
])("leaves both ledgers unchanged when $name", async ({ core, extension, reported }) => {
  writeMigrationFolder(folders.core, core);
  writeMigrationFolder(folders.extension, extension);
  const result = await migrateLedgers(h.db, folders, new AbortController().signal);
  expect(result).toEqual({ ok: false, error: expect.stringContaining(reported) });
  expect(await ledgerRows(h.db, "__drizzle_migrations")).toEqual(rowsFor(INTERLEAVED));
  expect(await extensionLedgerExists(h.db)).toBe(false);
});

test("an abort during the split stops before the next insert and rolls back", async () => {
  await h.db.execute(sql`create sequence insert_attempts`);
  await h.db.execute(sql`create function count_insert() returns trigger language plpgsql as
    $$ begin perform nextval('insert_attempts'); return new; end $$`);
  await h.db.execute(sql`create trigger count_insert before insert on drizzle.__drizzle_migrations
    for each row execute function count_insert()`);
  const controller = new AbortController();
  const blocker = await h.pool.connect();
  await blocker.query("begin; lock table drizzle.__drizzle_migrations in share mode");
  const outcome = migrateLedgers(h.db, folders, controller.signal).then(
    () => "finished",
    (e: unknown) => (e instanceof Error ? e.name : "unknown"),
  );
  await vi.waitFor(
    async () => {
      const waiting = await blocker.query(
        "select 1 from pg_locks where not granted and relation = 'drizzle.__drizzle_migrations'::regclass",
      );
      expect(waiting.rows).toHaveLength(1);
    },
    { timeout: LOCK_WAIT_MS },
  );
  controller.abort();
  await blocker.query("commit");
  blocker.release();
  expect(await outcome).toBe("AbortError");
  const attempts = await h.db.execute(sql`select is_called from insert_attempts`);
  expect(attempts.rows).toEqual([{ is_called: false }]);
  expect(await ledgerRows(h.db, "__drizzle_migrations")).toEqual(rowsFor(INTERLEAVED));
});
