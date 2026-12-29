import { writeFileSync } from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, expect, test } from "vitest";
import { type EmptyTestDb, makeEmptyDb } from "@/test/db";
import { type MigrationFolders, migrateLedgers } from "./migrateLedgers";
import {
  applyInterleaved,
  BADGES,
  extensionLedgerExists,
  INTERLEAVED,
  ITEMS,
  LATER_CORE,
  LATER_EXTENSION,
  ledgerRows,
  NAME,
  NAME_AND_SIZE_RESTAMPED,
  RESET,
  rowsFor,
  SIZE,
} from "./testing/interleavedFixtures";
import {
  makeMigrationFolders,
  writeInterleavedLedger,
  writeMigrationFolder,
} from "./testing/migrationFolders";

let h: EmptyTestDb;
let folders: MigrationFolders;
const signal = new AbortController().signal;

beforeEach(async () => {
  h = await makeEmptyDb();
  folders = makeMigrationFolders();
  writeMigrationFolder(folders.core, [ITEMS, NAME, SIZE, LATER_CORE]);
  writeMigrationFolder(folders.extension, [BADGES, RESET, LATER_EXTENSION]);
  writeInterleavedLedger(folders.extension, SIZE.tag, INTERLEAVED);
});

afterEach(async () => {
  await h.close();
  await h.drop();
});

const ledger = (table: string) => ledgerRows(h.db, table);

test("splits the ledger, reruns nothing and applies only what is new on each side", async () => {
  await applyInterleaved(h.db);
  expect(await migrateLedgers(h.db, folders, signal)).toEqual({
    ok: true,
    value: { splitInterleavedLedger: true },
  });
  expect(await ledger("__drizzle_migrations")).toEqual(rowsFor([ITEMS, NAME, SIZE, LATER_CORE]));
  expect(await ledger("__drizzle_extension_migrations")).toEqual(
    rowsFor([BADGES, RESET, LATER_EXTENSION]),
  );
  const items = await h.db.execute(sql`select id, note, name, size, seen from items`);
  expect(items.rows).toEqual([{ id: 1, note: "edited since", name: null, size: null, seen: null }]);
});

test("a second run finds nothing to split or apply", async () => {
  await applyInterleaved(h.db);
  await migrateLedgers(h.db, folders, signal);
  const before = [
    await ledger("__drizzle_migrations"),
    await ledger("__drizzle_extension_migrations"),
  ];
  expect(await migrateLedgers(h.db, folders, signal)).toEqual({
    ok: true,
    value: { splitInterleavedLedger: false },
  });
  expect([
    await ledger("__drizzle_migrations"),
    await ledger("__drizzle_extension_migrations"),
  ]).toEqual(before);
});

test("a fresh database ignores the interleaved ledger file", async () => {
  expect(await migrateLedgers(h.db, folders, signal)).toEqual({
    ok: true,
    value: { splitInterleavedLedger: false },
  });
  expect(await ledger("__drizzle_extension_migrations")).toHaveLength(3);
});

test("a database from before the first interleaved migration upgrades without a split", async () => {
  await applyInterleaved(h.db, [ITEMS]);
  expect(await migrateLedgers(h.db, folders, signal)).toEqual({
    ok: true,
    value: { splitInterleavedLedger: false },
  });
  expect(await ledger("__drizzle_migrations")).toHaveLength(4);
});

test.each([
  { name: "is behind", applied: INTERLEAVED.slice(0, 3), reported: NAME_AND_SIZE_RESTAMPED.tag },
  {
    name: "has an unlisted migration",
    applied: [...INTERLEAVED, { ...LATER_CORE, when: 600 }],
    reported: "600",
  },
  {
    name: "has different sql for a listed migration",
    applied: [
      ITEMS,
      { ...BADGES, sql: "CREATE TABLE badges (label int);" },
      ...INTERLEAVED.slice(2),
    ],
    reported: "0001_badges",
  },
])("refuses to split a ledger that $name and leaves it unchanged", async ({
  applied,
  reported,
}) => {
  await applyInterleaved(h.db, applied);
  const result = await migrateLedgers(h.db, folders, signal);
  expect(result).toEqual({ ok: false, error: expect.stringContaining(reported) });
  expect(await ledger("__drizzle_migrations")).toEqual(rowsFor(applied));
  expect(await extensionLedgerExists(h.db)).toBe(false);
});

test("refuses a partly converted database", async () => {
  await applyInterleaved(h.db);
  await h.db.execute(
    sql`create table drizzle.__drizzle_extension_migrations (id serial primary key, hash text not null, created_at bigint)`,
  );
  await h.db.execute(
    sql`insert into drizzle.__drizzle_extension_migrations (hash, created_at) values ('x', 300)`,
  );
  const result = await migrateLedgers(h.db, folders, signal);
  expect(result).toEqual({ ok: false, error: expect.stringContaining("partly split") });
  expect(await ledger("__drizzle_migrations")).toEqual(rowsFor(INTERLEAVED));
});

test("refuses a coreThrough tag that is not in the core journal", async () => {
  writeInterleavedLedger(folders.extension, "0009_unknown", INTERLEAVED);
  await applyInterleaved(h.db);
  const result = await migrateLedgers(h.db, folders, signal);
  expect(result).toEqual({ ok: false, error: expect.stringContaining("0009_unknown") });
});

test("refuses an interleaved ledger file it cannot read", async () => {
  writeFileSync(path.join(folders.extension, "interleaved-ledger.json"), '{"entries": []}');
  await applyInterleaved(h.db);
  const result = await migrateLedgers(h.db, folders, signal);
  expect(result).toEqual({ ok: false, error: expect.stringContaining("interleaved-ledger.json") });
});
