import { sql } from "drizzle-orm";
import { expect, it } from "vitest";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import type { AuthUser } from "@/features/permissions/types";
import { listArchivedThreads, listSentThreads } from "./folderReads";
import { listInbox } from "./router";
import { seedAccount } from "./send.visibility.test-helpers";

const signal = new AbortController().signal;
const EMAIL = "o@gunsnation.com";

it("shows the sender's own name in every list when the linked contact is hidden or deleted", async () => {
  await withTestDb(async (db) => {
    const mailboxOwner = await seedUser(db, { email: EMAIL });
    const contactOwner = await seedUser(db);
    const accountId = await seedAccount(db, mailboxOwner.id, EMAIL, signal);
    const person = (
      await db.execute(sql`
        INSERT INTO persons (name, owner_id, visibility_level)
        VALUES ('Secret Prospect', ${contactOwner.id}, 'all') RETURNING id
      `)
    ).rows[0] as { id: string };
    const thread = (
      await db.execute(sql`
        INSERT INTO email_threads (provider_thread_id, account_id, person_id, last_message_at)
        VALUES ('t1', ${accountId}, ${person.id}, now()) RETURNING id
      `)
    ).rows[0] as { id: string };
    await db.execute(sql`
      INSERT INTO email_messages
        (thread_id, account_id, provider_message_id, direction, from_email, from_name, sent_at)
      VALUES
        (${thread.id}, ${accountId}, 'm1', 'outbound', ${EMAIL}, 'Me', now()),
        (${thread.id}, ${accountId}, 'm2', 'inbound', 'jane@acme.com', 'Jane', now())
    `);
    const actor: AuthUser = {
      id: mailboxOwner.id,
      type: "regular",
      isActive: true,
      groupIds: new Set(),
    };
    const names = async () => {
      const inbox = await listInbox(db, { actor, filter: "all" }, signal);
      const sent = await listSentThreads(db, actor, signal);
      await db.execute(sql`UPDATE email_threads SET archived_at = now()`);
      const archived = await listArchivedThreads(db, actor, signal);
      await db.execute(sql`UPDATE email_threads SET archived_at = NULL`);
      return [inbox, sent, archived].map((page) => page.threads[0]?.senderName);
    };

    expect(await names()).toEqual(["Secret Prospect", "Secret Prospect", "Secret Prospect"]);
    await db.execute(sql`UPDATE persons SET visibility_level = 'owner'`);
    expect(await names()).toEqual(["Jane", "Jane", "Jane"]);
    await db.execute(sql`UPDATE persons SET visibility_level = 'all', deleted_at = now()`);
    expect(await names()).toEqual(["Jane", "Jane", "Jane"]);
  });
});
