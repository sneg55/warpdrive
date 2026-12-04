import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { makeEmptyDb } from "@/test/db";
import { applyMigrations } from "./migrate";

let h: Awaited<ReturnType<typeof makeEmptyDb>>;

beforeAll(async () => {
  h = await makeEmptyDb();
});

afterAll(async () => {
  await h.close();
  await h.drop();
});

test("concurrent applyMigrations calls both succeed and each migration applies once", async () => {
  const [a, b] = await Promise.all([applyMigrations(h.db), applyMigrations(h.db)]);
  expect(a.ok).toBe(true);
  expect(b.ok).toBe(true);
  const journal = JSON.parse(
    readFileSync(new URL("../../drizzle/meta/_journal.json", import.meta.url), "utf8"),
  ) as { entries: unknown[] };
  const rows = await h.db.execute(sql`select count(*)::int as n from drizzle.__drizzle_migrations`);
  expect(rows.rows).toHaveLength(1);
  expect(rows.rows[0]?.n).toBe(journal.entries.length);
});
