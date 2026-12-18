import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  new URL("./drizzle/0088_provider_neutral_identities.sql", import.meta.url),
  "utf8",
);

const threadIds = readFileSync(
  new URL("./drizzle/0091_provider_neutral_thread_ids.sql", import.meta.url),
  "utf8",
);

const enumImap = readFileSync(
  new URL("./drizzle/0092_add_imap_provider.sql", import.meta.url),
  "utf8",
);

const folderState = readFileSync(
  new URL("./drizzle/0093_imap_folder_state.sql", import.meta.url),
  "utf8",
);

const smtpEndpoint = readFileSync(
  new URL("./drizzle/0094_imap_smtp_endpoint.sql", import.meta.url),
  "utf8",
);

const threadingHeaders = readFileSync(
  new URL("./drizzle/0095_imap_threading_headers.sql", import.meta.url),
  "utf8",
);

const reconnectedAt = readFileSync(
  new URL("./drizzle/0096_email_account_reconnected_at.sql", import.meta.url),
  "utf8",
);

describe("0091 provider neutral thread ids migration", () => {
  it("renames the gmail id columns instead of dropping them", () => {
    expect(threadIds).toContain(
      'ALTER TABLE "email_threads" RENAME COLUMN "gmail_thread_id" TO "provider_thread_id"',
    );
    expect(threadIds).toContain(
      'ALTER TABLE "email_messages" RENAME COLUMN "gmail_message_id" TO "provider_message_id"',
    );
    expect(threadIds).toContain(
      'ALTER TABLE "email_send_attempts" RENAME COLUMN "gmail_message_id" TO "provider_message_id"',
    );
    expect(threadIds).toContain(
      'ALTER TABLE "email_message_attachments" RENAME COLUMN "gmail_attachment_id" TO "provider_attachment_id"',
    );
  });

  it("renames the unique constraints", () => {
    expect(threadIds).toContain(
      'ALTER TABLE "email_threads" RENAME CONSTRAINT "uq_thread_acct_gmail" TO "uq_thread_acct_provider"',
    );
    expect(threadIds).toContain(
      'ALTER TABLE "email_messages" RENAME CONSTRAINT "uq_msg_acct_gmail" TO "uq_msg_acct_provider"',
    );
  });
});

describe("0088 provider neutral identities migration", () => {
  it("backfills google identities into user_identities", () => {
    expect(migration).toContain('INSERT INTO "user_identities"');
  });

  it("does not write avatar urls", () => {
    expect(migration).not.toContain('"avatar_url"');
  });
});

describe("0092 add imap provider migration", () => {
  it("adds the enum value and changes nothing else", () => {
    expect(enumImap).toContain("ALTER TYPE \"email_provider\" ADD VALUE 'imap'");
    expect(enumImap).not.toMatch(/DROP|DELETE|UPDATE|RENAME/i);
  });
});

describe("0093 imap folder state migration", () => {
  it("creates the folder role enum and the folder state table", () => {
    expect(folderState).toContain('CREATE TYPE "imap_folder_role" AS ENUM');
    expect(folderState).toContain('CREATE TABLE "email_account_folder_state"');
    expect(folderState).toContain(
      'CONSTRAINT "uq_folder_state_acct_folder" UNIQUE("account_id","folder")',
    );
  });

  it("records the folder and uid of each provider message", () => {
    expect(folderState).toContain('ALTER TABLE "email_messages" ADD COLUMN "provider_folder" text');
    expect(folderState).toContain('ALTER TABLE "email_messages" ADD COLUMN "provider_uid" bigint');
    expect(folderState).toContain(
      'CREATE INDEX "email_messages_acct_folder_uid_idx" ON "email_messages" USING btree ("account_id","provider_folder","provider_uid")',
    );
  });

  it("stores the per-account capabilities and guards connected imap mailboxes", () => {
    expect(folderState).toContain(
      'ALTER TABLE "email_accounts" ADD COLUMN "provider_capabilities" jsonb',
    );
    expect(folderState).toContain(
      "ADD CONSTRAINT \"email_account_connected_requires_credentials\" CHECK (provider = 'gmail' OR status = 'disconnected' OR (provider_base_url IS NOT NULL AND provider_credentials_enc IS NOT NULL))",
    );
  });
});

describe("0094 imap smtp endpoint migration", () => {
  it("adds an explicit submission endpoint per mailbox", () => {
    expect(smtpEndpoint).toContain('ALTER TABLE "email_accounts" ADD COLUMN "smtp_host" text');
    expect(smtpEndpoint).toContain('ALTER TABLE "email_accounts" ADD COLUMN "smtp_port" integer');
  });

  it("adds only nullable columns so existing mailboxes are untouched", () => {
    expect(smtpEndpoint).not.toMatch(/NOT NULL|DROP|DELETE|UPDATE/i);
  });
});

describe("0095 imap threading headers migration", () => {
  it("stores the references chain and in-reply-to per message", () => {
    expect(threadingHeaders).toContain(
      'ALTER TABLE "email_messages" ADD COLUMN "provider_references" text',
    );
    expect(threadingHeaders).toContain(
      'ALTER TABLE "email_messages" ADD COLUMN "provider_in_reply_to" text',
    );
  });

  it("adds only nullable columns so existing mail is untouched", () => {
    expect(threadingHeaders).not.toMatch(/NOT NULL|DROP|DELETE|UPDATE/i);
  });
});

describe("0096 email account reconnected_at migration", () => {
  it("adds the reconnect timestamp as a nullable column", () => {
    expect(reconnectedAt).toContain(
      'ALTER TABLE "email_accounts" ADD COLUMN "reconnected_at" timestamp with time zone;',
    );
  });

  it("baselines existing mailboxes on their last update, so a mailbox reconnected before the upgrade does not pause on its first refusal", () => {
    expect(reconnectedAt).toContain(
      'UPDATE "email_accounts" SET "reconnected_at" = "updated_at" WHERE "reconnected_at" IS NULL;',
    );
  });
});
