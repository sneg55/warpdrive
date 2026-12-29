import { rmdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { type EmptyTestDb, makeEmptyDb } from "@/test/db";
import { type MigrationFolders, migrateLedgers } from "./migrateLedgers";
import { makeMigrationFolders, writeMigrationFolder } from "./testing/migrationFolders";

const CORE_1 = { tag: "0000_items", when: 100, sql: "CREATE TABLE items (id int PRIMARY KEY);" };
const CORE_2 = { tag: "0001_item_name", when: 200, sql: "ALTER TABLE items ADD COLUMN name text;" };
const CORE_LATE = { tag: "0002_seen", when: 300, sql: "ALTER TABLE items ADD COLUMN seen bool;" };
const EXTENSION_1 = {
  tag: "0000_item_badges",
  when: 900,
  sql: "CREATE TABLE item_badges (item_id int REFERENCES items(id));",
};
const EXTENSION_2 = {
  tag: "0001_badge_label",
  when: 950,
  sql: "ALTER TABLE item_badges ADD COLUMN label text;",
};

let h: EmptyTestDb;
let folders: MigrationFolders;
const signal = new AbortController().signal;

beforeEach(async () => {
  h = await makeEmptyDb();
  folders = makeMigrationFolders();
});

afterEach(async () => {
  await h.close();
  await h.drop();
});

async function columns(table: string): Promise<unknown[]> {
  const r = await h.db.execute(
    sql`select column_name from information_schema.columns
        where table_schema = 'public' and table_name = ${table} order by ordinal_position`,
  );
  return r.rows.map((row) => row.column_name);
}

async function ledger(table: string): Promise<number[]> {
  const r = await h.db.execute(
    sql`select created_at from drizzle.${sql.identifier(table)} order by created_at`,
  );
  return r.rows.map((row) => Number(row.created_at));
}

test("without extension migrations only the core ledger exists", async () => {
  writeMigrationFolder(folders.core, [CORE_1, CORE_2]);
  expect(await migrateLedgers(h.db, folders, signal)).toEqual({
    ok: true,
    value: { splitInterleavedLedger: false },
  });
  const tables = await h.db.execute(
    sql`select table_name from information_schema.tables where table_schema = 'drizzle'`,
  );
  expect(tables.rows).toEqual([{ table_name: "__drizzle_migrations" }]);
});

test("without extension migrations drizzle skips an out of order core migration, as before", async () => {
  writeMigrationFolder(folders.core, [CORE_1, CORE_LATE]);
  await migrateLedgers(h.db, folders, signal);
  writeMigrationFolder(folders.core, [CORE_1, CORE_2, CORE_LATE]);
  expect((await migrateLedgers(h.db, folders, signal)).ok).toBe(true);
  expect(await columns("items")).toEqual(["id", "seen"]);
});

test("extension migrations run after core and are recorded in their own ledger", async () => {
  writeMigrationFolder(folders.core, [CORE_1]);
  writeMigrationFolder(folders.extension, [EXTENSION_1]);
  expect((await migrateLedgers(h.db, folders, signal)).ok).toBe(true);
  expect(await columns("item_badges")).toEqual(["item_id"]);
  expect(await ledger("__drizzle_migrations")).toEqual([100]);
  expect(await ledger("__drizzle_extension_migrations")).toEqual([900]);
});

test("a core migration older than the newest extension migration still applies", async () => {
  writeMigrationFolder(folders.core, [CORE_1]);
  writeMigrationFolder(folders.extension, [EXTENSION_1]);
  await migrateLedgers(h.db, folders, signal);
  writeMigrationFolder(folders.core, [CORE_1, CORE_2]);
  writeMigrationFolder(folders.extension, [EXTENSION_1, EXTENSION_2]);
  expect((await migrateLedgers(h.db, folders, signal)).ok).toBe(true);
  expect(await columns("items")).toEqual(["id", "name"]);
  expect(await columns("item_badges")).toEqual(["item_id", "label"]);
});

test("a core migration that drizzle would skip is an error and nothing is applied", async () => {
  writeMigrationFolder(folders.core, [CORE_1, CORE_LATE]);
  writeMigrationFolder(folders.extension, [EXTENSION_1]);
  await migrateLedgers(h.db, folders, signal);
  writeMigrationFolder(folders.core, [CORE_1, CORE_2, CORE_LATE]);
  writeMigrationFolder(folders.extension, [EXTENSION_1, EXTENSION_2]);
  const result = await migrateLedgers(h.db, folders, signal);
  expect(result).toEqual({ ok: false, error: expect.stringContaining("0001_item_name") });
  expect(await columns("item_badges")).toEqual(["item_id"]);
});

test("an extension migration that drizzle would skip is an error", async () => {
  writeMigrationFolder(folders.core, [CORE_1]);
  const harmless = { ...EXTENSION_2, sql: "SELECT 1;" };
  writeMigrationFolder(folders.extension, [harmless]);
  await migrateLedgers(h.db, folders, signal);
  writeMigrationFolder(folders.extension, [EXTENSION_1, harmless]);
  const result = await migrateLedgers(h.db, folders, signal);
  expect(result).toEqual({ ok: false, error: expect.stringContaining("0000_item_badges") });
});

test("a ledger row that no migration file accounts for is an error", async () => {
  writeMigrationFolder(folders.core, [CORE_1, CORE_2]);
  writeMigrationFolder(folders.extension, [EXTENSION_1]);
  await migrateLedgers(h.db, folders, signal);
  await h.db.execute(
    sql`insert into drizzle.__drizzle_migrations (hash, created_at) values ('x', 150)`,
  );
  const result = await migrateLedgers(h.db, folders, signal);
  expect(result).toEqual({ ok: false, error: expect.stringContaining("150") });
});

test("a ledger ahead of the build is accepted, so an older release can be redeployed", async () => {
  writeMigrationFolder(folders.core, [CORE_1, CORE_2]);
  writeMigrationFolder(folders.extension, [EXTENSION_1]);
  await migrateLedgers(h.db, folders, signal);
  writeMigrationFolder(folders.core, [CORE_1]);
  expect((await migrateLedgers(h.db, folders, signal)).ok).toBe(true);
});

test.each([
  { side: "core", editedTag: CORE_1.tag },
  { side: "extension", editedTag: EXTENSION_1.tag },
])("an applied $side migration whose sql changed is an error and nothing is applied", async ({
  editedTag,
}) => {
  writeMigrationFolder(folders.core, [CORE_1]);
  writeMigrationFolder(folders.extension, [EXTENSION_1]);
  await migrateLedgers(h.db, folders, signal);
  const edit = (m: typeof CORE_1) =>
    m.tag === editedTag ? { ...m, sql: `${m.sql} SELECT 1;` } : m;
  writeMigrationFolder(folders.core, [edit(CORE_1), CORE_2]);
  writeMigrationFolder(folders.extension, [edit(EXTENSION_1), EXTENSION_2]);
  const result = await migrateLedgers(h.db, folders, signal);
  expect(result).toEqual({ ok: false, error: expect.stringContaining(editedTag) });
  expect(await columns("items")).toEqual(["id"]);
  expect(await columns("item_badges")).toEqual(["item_id"]);
});

test.each([
  { side: "core", tag: CORE_1.tag },
  { side: "extension", tag: EXTENSION_1.tag },
] as const)("a $side journal entry without its sql file is an error", async ({ side, tag }) => {
  writeMigrationFolder(folders.core, [CORE_1]);
  writeMigrationFolder(folders.extension, [EXTENSION_1]);
  rmSync(path.join(folders[side], `${tag}.sql`));
  const result = await migrateLedgers(h.db, folders, signal);
  expect(result).toEqual({ ok: false, error: expect.stringContaining(`${tag}.sql`) });
});

test("a missing extension folder is an error, not an empty one", async () => {
  writeMigrationFolder(folders.core, [CORE_1]);
  rmdirSync(folders.extension);
  const result = await migrateLedgers(h.db, folders, signal);
  expect(result).toEqual({ ok: false, error: expect.stringContaining(folders.extension) });
});

test("extension sql files without a journal are an error", async () => {
  writeMigrationFolder(folders.core, [CORE_1]);
  writeFileSync(path.join(folders.extension, "0000_item_badges.sql"), EXTENSION_1.sql);
  const result = await migrateLedgers(h.db, folders, signal);
  expect(result).toEqual({ ok: false, error: expect.stringContaining("_journal.json") });
});

test("an extension journal that cannot be read is an error", async () => {
  writeMigrationFolder(folders.core, [CORE_1]);
  writeMigrationFolder(folders.extension, [EXTENSION_1]);
  writeFileSync(path.join(folders.extension, "meta", "_journal.json"), '{"entries": [{}]}');
  const result = await migrateLedgers(h.db, folders, signal);
  expect(result).toEqual({ ok: false, error: expect.stringContaining("_journal.json") });
});

test("an aborted run applies nothing", async () => {
  writeMigrationFolder(folders.core, [CORE_1]);
  writeMigrationFolder(folders.extension, [EXTENSION_1]);
  await expect(migrateLedgers(h.db, folders, AbortSignal.abort())).rejects.toThrow(/abort/i);
  expect(await columns("items")).toEqual([]);
});
