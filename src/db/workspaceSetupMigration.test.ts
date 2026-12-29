import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { syncBaseCurrency } from "@/features/settings/settingsRepo";
import { makeEmptyDb } from "@/test/db";
import { applyMigrations } from "./migrate";
import { makeMigrationFolders } from "./testing/migrationFolders";

const DRIZZLE = fileURLToPath(new URL("../../drizzle", import.meta.url));
const SETUP_MIGRATION = "0102_workspace_setup";
let before: string;

beforeAll(() => {
  before = mkdtempSync(path.join(tmpdir(), "wd-before-setup-"));
  cpSync(DRIZZLE, before, {
    recursive: true,
    filter: (source) => !source.endsWith("_snapshot.json"),
  });
  const file = path.join(before, "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(file, "utf8")) as { entries: { tag: string }[] };
  const at = journal.entries.findIndex((e) => e.tag === SETUP_MIGRATION);
  expect(at).toBeGreaterThan(0);
  writeFileSync(file, JSON.stringify({ ...journal, entries: journal.entries.slice(0, at) }));
});
afterAll(() => {
  rmSync(before, { recursive: true, force: true });
});

type EmptyDb = Awaited<ReturnType<typeof makeEmptyDb>>;

async function withEmptyDb(run: (h: EmptyDb) => Promise<void>): Promise<void> {
  const h = await makeEmptyDb();
  try {
    await run(h);
  } finally {
    await h.close();
    await h.drop();
  }
}

async function setupRow(h: EmptyDb) {
  const r = await h.db.execute(
    sql`SELECT setup_marked_steps AS marked, setup_finished_at IS NOT NULL AS finished,
      setup_hidden_at IS NOT NULL AS hidden, company_name AS company FROM settings`,
  );
  return r.rows;
}

const upgrade = async (h: EmptyDb) =>
  expect(await applyMigrations(h.db)).toMatchObject({ ok: true });
const atPreviousVersion = async (h: EmptyDb) =>
  expect(
    await applyMigrations(h.db, undefined, { ...makeMigrationFolders(), core: before }),
  ).toMatchObject({ ok: true });

test("a workspace whose first admin has signed in counts as set up after the upgrade", async () => {
  await withEmptyDb(async (h) => {
    await atPreviousVersion(h);
    await h.db.execute(
      sql`INSERT INTO settings (company_name, bootstrapped_at) VALUES ('Acme', '2026-01-05T09:00:00Z')`,
    );
    await upgrade(h);
    expect(await setupRow(h)).toEqual([
      { marked: {}, finished: true, hidden: false, company: "Acme" },
    ]);
  });
});

test("a workspace that nobody has signed in to yet still gets setup after the upgrade", async () => {
  await withEmptyDb(async (h) => {
    await atPreviousVersion(h);
    await h.db.execute(sql`INSERT INTO settings (company_name) VALUES ('Acme')`);
    await upgrade(h);
    expect(await setupRow(h)).toEqual([
      { marked: {}, finished: false, hidden: false, company: "Acme" },
    ]);
  });
});

test("a fresh install has no settings row to finish, and the one the migrate step adds is open", async () => {
  await withEmptyDb(async (h) => {
    await upgrade(h);
    expect(await setupRow(h)).toEqual([]);
    await syncBaseCurrency(
      h.db as unknown as Parameters<typeof syncBaseCurrency>[0],
      "EUR",
      new AbortController().signal,
    );
    await upgrade(h);
    expect(await setupRow(h)).toEqual([
      { marked: {}, finished: false, hidden: false, company: null },
    ]);
  });
});
