import { ImapFlow } from "imapflow";

export const SEED_MESSAGES = [
  {
    folder: "INBOX",
    messageId: "seed-inbox@warpdrive.local",
    subject: "Seeded inbox message",
    from: "customer@example.com",
    body: "This message is seeded so the IMAP integration tests have something to read.",
  },
  {
    folder: "Sent",
    messageId: "seed-sent@warpdrive.local",
    subject: "Seeded sent message",
    from: "imap1@warpdrive.local",
    body: "This message is seeded so the Sent folder import has something to find.",
  },
  {
    folder: "Trash",
    messageId: "seed-trash@warpdrive.local",
    subject: "Seeded trashed message",
    from: "customer@example.com",
    body: "This message is seeded so the trash reconcile has something to reconcile.",
  },
] as const;

export function raw(message: (typeof SEED_MESSAGES)[number]): Buffer {
  return Buffer.from(
    [
      `Message-ID: <${message.messageId}>`,
      `From: ${message.from}`,
      "To: imap1@warpdrive.local",
      `Subject: ${message.subject}`,
      "Date: Mon, 07 Apr 2025 10:00:00 +0000",
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=utf-8",
      "",
      message.body,
    ].join("\r\n"),
    "utf8",
  );
}

const SEED_CONNECT_ATTEMPTS = 30;
const SEED_CONNECT_DELAY_MS = 2_000;

const REFUSED_CODES = new Set([
  "ECONNREFUSED",
  "ETIMEDOUT",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ECONNRESET",
]);

const TRANSIENT_AUTH_RESPONSE_CODES = new Set(["UNAVAILABLE"]);

interface ImapErrorFields {
  code?: unknown;
  authenticationFailed?: unknown;
  serverResponseCode?: unknown;
}

function imapErrorFields(e: unknown): ImapErrorFields {
  if (typeof e !== "object" || e === null) return {};
  return e;
}

export function isTransientFailure(e: unknown): boolean {
  const fields = imapErrorFields(e);
  if (typeof fields.code === "string" && REFUSED_CODES.has(fields.code)) return true;
  return (
    fields.authenticationFailed === true &&
    typeof fields.serverResponseCode === "string" &&
    TRANSIENT_AUTH_RESPONSE_CODES.has(fields.serverResponseCode)
  );
}

export async function retryTransient<T>(
  run: () => Promise<T>,
  args: { attempts: number; delayMs: number },
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (e) {
      if (!isTransientFailure(e) || attempt >= args.attempts) throw e;
      console.warn(`[dovecot-seed] waiting for the imap server (${attempt}/${args.attempts - 1})`);
      await new Promise((resolve) => setTimeout(resolve, args.delayMs));
    }
  }
}

export interface SeedTarget {
  host: string;
  port: number;
  user: string;
  password: string;
  secure: boolean;
}

async function hasMessage(client: ImapFlow, folder: string, messageId: string): Promise<boolean> {
  const box = await client.mailboxOpen(folder, { readOnly: true });
  if (box.exists === 0) return false;
  const found = await client.search({ header: { "message-id": `<${messageId}>` } }, { uid: true });
  return found !== false && Array.isArray(found) && found.length > 0;
}

export async function seedMailboxes(target: SeedTarget): Promise<string[]> {
  const client = new ImapFlow({
    host: target.host,
    port: target.port,
    secure: target.secure,
    auth: { user: target.user, pass: target.password },
    tls: { rejectUnauthorized: false },
    logger: false,
    disableAutoIdle: true,
  });
  const created: string[] = [];
  await client.connect();
  try {
    for (const message of SEED_MESSAGES) {
      const exists = await hasMessage(client, message.folder, message.messageId);
      if (exists) continue;
      await client.append(message.folder, raw(message));
      created.push(`${message.folder}/${message.messageId}`);
    }
  } finally {
    await client.logout().catch(() => client.close());
  }
  return created;
}

function fromEnv(): SeedTarget {
  return {
    host: process.env.IMAP_TEST_HOST ?? "127.0.0.1",
    port: Number(process.env.IMAP_TEST_SECURE_PORT ?? 31993),
    user: process.env.IMAP_TEST_USER ?? "imap1",
    password: process.env.IMAP_TEST_PASSWORD ?? "imap-password",
    secure: (process.env.IMAP_TEST_SECURE ?? "true") !== "false",
  };
}

async function main(): Promise<void> {
  const created = await retryTransient(() => seedMailboxes(fromEnv()), {
    attempts: SEED_CONNECT_ATTEMPTS,
    delayMs: SEED_CONNECT_DELAY_MS,
  });
  console.warn(`[dovecot-seed] appended ${created.length} message(s)`);
}

if (process.argv[1]?.endsWith("seedDovecot.ts") === true) {
  main().catch((e: unknown) => {
    console.error("seed-dovecot failed:", e);
    process.exit(1);
  });
}
