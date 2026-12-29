import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { makeEmptyDb } from "@/test/db";
import { applyMigrations } from "./migrate";
import { makeMigrationFolders, writeMigrationFolder } from "./testing/migrationFolders";

let h: Awaited<ReturnType<typeof makeEmptyDb>>;

beforeAll(async () => {
  h = await makeEmptyDb();
});
afterAll(async () => {
  await h.close();
  await h.drop();
});

test("applyMigrations brings an empty db to a usable schema", async () => {
  const result = await applyMigrations(h.db);
  expect(result.ok).toBe(true);
  const tables = await h.db.execute(
    sql`SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name='users'`,
  );
  expect(tables.rows).toHaveLength(1);
});

test("applyMigrations builds the trigram search indexes", async () => {
  const r = await h.db.execute(sql`SELECT 1 FROM pg_indexes WHERE indexname = 'deals_title_trgm'`);
  expect(r.rows).toHaveLength(1);
});

test("applyMigrations honors explicit migration folders", async () => {
  const folders = { core: "/nonexistent/drizzle/folder", extension: "/nonexistent/extension" };
  const result = await applyMigrations(h.db, undefined, folders);
  expect(result.ok).toBe(false);
});

test("applyMigrations runs extension migrations after core", async () => {
  const folders = makeMigrationFolders();
  writeMigrationFolder(folders.core, [
    { tag: "0000_users", when: 1, sql: "CREATE TABLE users (id uuid PRIMARY KEY);" },
  ]);
  writeMigrationFolder(folders.extension, [
    {
      tag: "0000_badges",
      when: 1,
      sql: "CREATE TABLE badges (user_id uuid REFERENCES users(id));",
    },
  ]);
  const empty = await makeEmptyDb();
  try {
    await applyMigrations(empty.db, undefined, folders);
    const badges = await empty.db.execute(sql`SELECT to_regclass('public.badges') AS found`);
    expect(badges.rows).toEqual([{ found: "badges" }]);
  } finally {
    await empty.close();
    await empty.drop();
  }
});
