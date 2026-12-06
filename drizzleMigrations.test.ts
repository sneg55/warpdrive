import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  new URL("./drizzle/0088_provider_neutral_identities.sql", import.meta.url),
  "utf8",
);

const threadIds = readFileSync(
  new URL("./drizzle/0090_provider_neutral_thread_ids.sql", import.meta.url),
  "utf8",
);

describe("0090 provider neutral thread ids migration", () => {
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
