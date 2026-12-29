import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import {
  type MigrationFixture,
  makeMigrationFolders,
  sqlHash,
  writeMigrationFolder,
} from "./migrationFolders";

type FixtureDb = NodePgDatabase<Record<string, never>>;

export const ITEMS = {
  tag: "0000_items",
  when: 100,
  sql: "CREATE TABLE items (id int, note text);",
};
export const NAME = {
  tag: "0001_name",
  when: 200,
  sql: "ALTER TABLE items ADD COLUMN name text;",
};
export const SIZE = { tag: "0002_size", when: 250, sql: "ALTER TABLE items ADD COLUMN size int;" };
export const LATER_CORE = {
  tag: "0003_seen",
  when: 800,
  sql: "ALTER TABLE items ADD COLUMN seen bool;",
};
export const BADGES = { tag: "0000_badges", when: 300, sql: "CREATE TABLE badges (label text);" };
export const RESET = { tag: "0001_reset", when: 400, sql: "UPDATE items SET note = 'reset';" };
export const LATER_EXTENSION = {
  tag: "0002_badge_color",
  when: 700,
  sql: "ALTER TABLE badges ADD COLUMN color text;",
};
export const NAME_AND_SIZE_RESTAMPED = {
  tag: "0003_name_and_size",
  when: 500,
  sql: `${NAME.sql}${SIZE.sql}`,
};
export const INTERLEAVED: MigrationFixture[] = [
  ITEMS,
  { ...BADGES, tag: "0001_badges" },
  { ...RESET, tag: "0002_reset" },
  NAME_AND_SIZE_RESTAMPED,
];

export const rowsFor = (migrations: MigrationFixture[]) =>
  migrations.map((m) => ({ hash: sqlHash(m.sql), when: m.when }));

export async function applyInterleaved(
  db: FixtureDb,
  migrations: MigrationFixture[] = INTERLEAVED,
): Promise<void> {
  const { core } = makeMigrationFolders();
  writeMigrationFolder(core, migrations);
  await migrate(db, { migrationsFolder: core });
  await db.execute(sql`insert into items (id, note) values (1, 'edited since')`);
}

export async function ledgerRows(
  db: FixtureDb,
  table: string,
): Promise<{ hash: unknown; when: number }[]> {
  const r = await db.execute(
    sql`select hash, created_at from drizzle.${sql.identifier(table)} order by created_at`,
  );
  return r.rows.map((row) => ({ hash: row.hash, when: Number(row.created_at) }));
}

export async function extensionLedgerExists(db: FixtureDb): Promise<boolean> {
  const r = await db.execute(
    sql`select to_regclass('drizzle.__drizzle_extension_migrations') is not null as found`,
  );
  return r.rows[0]?.found === true;
}
