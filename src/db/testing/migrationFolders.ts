import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll } from "vitest";
import { INTERLEAVED_LEDGER_FILE } from "@/constants/migrations";

export interface MigrationFixture {
  tag: string;
  when: number;
  sql: string;
}

export function sqlHash(sqlText: string): string {
  return createHash("sha256").update(sqlText).digest("hex");
}

export function writeMigrationFolder(folder: string, migrations: MigrationFixture[]): void {
  mkdirSync(path.join(folder, "meta"), { recursive: true });
  for (const m of migrations) writeFileSync(path.join(folder, `${m.tag}.sql`), m.sql);
  const entries = migrations.map(({ tag, when }, idx) => ({
    idx,
    version: "7",
    when,
    tag,
    breakpoints: true,
  }));
  writeFileSync(
    path.join(folder, "meta", "_journal.json"),
    JSON.stringify({ version: "7", dialect: "postgresql", entries }),
  );
}

export function writeInterleavedLedger(
  folder: string,
  coreThrough: string,
  migrations: MigrationFixture[],
): void {
  const entries = migrations.map(({ tag, when, sql }) => ({ tag, when, hash: sqlHash(sql) }));
  writeFileSync(
    path.join(folder, INTERLEAVED_LEDGER_FILE),
    JSON.stringify({ coreThrough, entries }),
  );
}

const createdRoots: string[] = [];

afterAll(() => {
  for (const root of createdRoots) rmSync(root, { recursive: true, force: true });
});

export function makeMigrationFolders(): { core: string; extension: string } {
  const root = mkdtempSync(path.join(tmpdir(), "wd-migrations-"));
  createdRoots.push(root);
  const folders = { core: path.join(root, "core"), extension: path.join(root, "extension") };
  mkdirSync(folders.core);
  mkdirSync(folders.extension);
  return folders;
}
