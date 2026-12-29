import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { TestProject } from "vitest/node";
import { AppError, ERROR_IDS } from "./src/constants/errorIds";
import { migrateLedgers } from "./src/db/migrateLedgers";
import { ensureSearchIndexes } from "./src/db/searchIndexes";

const MIGRATION_FOLDERS = {
  core: fileURLToPath(new URL("./drizzle", import.meta.url)),
  extension: fileURLToPath(new URL("./drizzle-extension", import.meta.url)),
};
const MIGRATIONS_JOURNAL = fileURLToPath(new URL("./drizzle/meta/_journal.json", import.meta.url));

export const TEMPLATE_DB = "wd_template";

export interface TestPgConnection {
  host: string;
  port: number;
  user: string;
  password: string;
  adminDatabase: string;
  template: string;
}

export interface ImapTestConnection {
  host: string;
  securePort: number;
  starttlsPort: number;
  user: string;
  password: string;
  caFile?: string;
}

export interface SmtpTestConnection {
  starttlsHost: string;
  starttlsPort: number;
  tlsHost: string;
  tlsPort: number;
}

declare module "vitest" {
  interface ProvidedContext {
    testPg: TestPgConnection;
    imapTest?: ImapTestConnection;
    smtpTest?: SmtpTestConnection;
  }
}

export interface ExternalTarget {
  host: string;
  port: number;
  user: string;
  password: string;
  adminDatabase: string;
}

export function externalTarget(): ExternalTarget | undefined {
  const url = process.env.WD_TEST_PG_URL;
  if (url === undefined || url.length === 0) return undefined;
  const parsed = new URL(url);
  return {
    host: parsed.hostname,
    port: parsed.port === "" ? 5432 : Number(parsed.port),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    adminDatabase: parsed.pathname.replace(/^\//, ""),
  };
}

export function smtpTarget(): SmtpTestConnection | undefined {
  const starttlsHost = process.env.SMTP_TEST_STARTTLS_HOST;
  const starttlsPort = process.env.SMTP_TEST_STARTTLS_PORT;
  const tlsHost = process.env.SMTP_TEST_TLS_HOST;
  const tlsPort = process.env.SMTP_TEST_TLS_PORT;
  if (starttlsHost === undefined || starttlsPort === undefined) return undefined;
  if (tlsHost === undefined || tlsPort === undefined) return undefined;
  return {
    starttlsHost,
    starttlsPort: Number(starttlsPort),
    tlsHost,
    tlsPort: Number(tlsPort),
  };
}

export function imapTarget(): ImapTestConnection | undefined {
  const host = process.env.IMAP_TEST_HOST;
  const user = process.env.IMAP_TEST_USER;
  const password = process.env.IMAP_TEST_PASSWORD;
  const securePort = process.env.IMAP_TEST_SECURE_PORT;
  const starttlsPort = process.env.IMAP_TEST_STARTTLS_PORT;
  if (host === undefined || user === undefined || password === undefined) return undefined;
  if (securePort === undefined || starttlsPort === undefined) return undefined;
  const caFile = process.env.IMAP_TEST_CA;
  return {
    host,
    user,
    password,
    securePort: Number(securePort),
    starttlsPort: Number(starttlsPort),
    caFile: caFile === undefined || caFile.length === 0 ? undefined : caFile,
  };
}

let container: StartedPostgreSqlContainer | undefined;

async function containerTarget(): Promise<ExternalTarget> {
  container = await new PostgreSqlContainer("postgres:16-alpine")
    .withCommand([
      "postgres",
      "-c",
      "max_connections=300",
      "-c",
      "fsync=off",
      "-c",
      "full_page_writes=off",
    ])
    .start();
  return {
    host: container.getHost(),
    port: container.getPort(),
    user: container.getUsername(),
    password: container.getPassword(),
    adminDatabase: container.getDatabase(),
  };
}

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const target = externalTarget() ?? (await containerTarget());
  const { adminDatabase, ...endpoint } = target;
  const adminPool = new Pool({ ...endpoint, database: adminDatabase, max: 2 });
  const existing = await adminPool.query("SELECT 1 FROM pg_database WHERE datname = $1", [
    TEMPLATE_DB,
  ]);
  if (existing.rows.length === 0) {
    await adminPool.query(`CREATE DATABASE ${TEMPLATE_DB}`);
  }
  await adminPool.end();

  const templatePool = new Pool({ ...endpoint, database: TEMPLATE_DB, max: 2 });
  const templateDb = drizzle(templatePool);
  await templateDb.execute(sql`CREATE EXTENSION IF NOT EXISTS pgcrypto`);
  await templateDb.execute(sql`CREATE EXTENSION IF NOT EXISTS citext`);
  if (existsSync(MIGRATIONS_JOURNAL)) {
    const { signal } = new AbortController();
    const migrated = await migrateLedgers(templateDb, MIGRATION_FOLDERS, signal);
    if (!migrated.ok)
      throw new AppError(ERROR_IDS.DB_INVARIANT, `migrateLedgers failed: ${migrated.error}`);
    const indexes = await ensureSearchIndexes(templateDb, signal);
    if (!indexes.ok)
      throw new AppError(ERROR_IDS.DB_INVARIANT, `ensureSearchIndexes failed: ${indexes.error}`);
  }
  await templatePool.end();

  project.provide("testPg", { ...endpoint, adminDatabase, template: TEMPLATE_DB });
  const imap = imapTarget();
  if (imap !== undefined) project.provide("imapTest", imap);
  const smtp = smtpTarget();
  if (smtp !== undefined) project.provide("smtpTest", smtp);

  return async () => {
    await container?.stop();
  };
}
