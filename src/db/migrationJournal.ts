import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { z } from "zod";
import { err, ok, type Result } from "@/types/result";

const journalSchema = z.object({
  entries: z.array(z.object({ tag: z.string(), when: z.number() })),
});

export interface JournalMigration {
  tag: string;
  when: number;
  hash: string;
}

export function readJsonFile<T>(file: string, schema: z.ZodType<T>): Result<T, string> {
  try {
    const parsed = schema.safeParse(JSON.parse(readFileSync(file, "utf8")));
    if (parsed.success) return ok(parsed.data);
    return err(`cannot read ${file}: ${z.prettifyError(parsed.error)}`);
  } catch (e) {
    return err(`cannot read ${file}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

export function readJournal(folder: string): Result<JournalMigration[], string> {
  const journal = readJsonFile(path.join(folder, "meta", "_journal.json"), journalSchema);
  if (!journal.ok) return journal;
  try {
    const files = readMigrationFiles({ migrationsFolder: folder });
    return ok(
      journal.value.entries.map(({ tag, when }, i) => ({ tag, when, hash: files[i]?.hash ?? "" })),
    );
  } catch (e) {
    return err(e instanceof Error ? e.message : String(e));
  }
}

export function readExtensionJournal(folder: string): Result<JournalMigration[], string> {
  if (!existsSync(folder)) return err(`extension migrations folder not found: ${folder}`);
  if (existsSync(path.join(folder, "meta", "_journal.json"))) return readJournal(folder);
  if (readdirSync(folder).some((name) => name.endsWith(".sql"))) {
    return err(`extension migrations have no meta/_journal.json: ${folder}`);
  }
  return ok([]);
}
