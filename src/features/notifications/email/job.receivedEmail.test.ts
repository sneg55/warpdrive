import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { notifications } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import type { SystemMessage } from "@/features/email/sendSystem";
import { setPreference } from "@/features/notifications/preferences";
import { ok } from "@/types/result";
import { runEmailNotificationJob } from "./job";

type TestDb = Parameters<Parameters<typeof withTestDb>[0]>[0];

async function row<T>(db: TestDb, q: ReturnType<typeof sql>): Promise<T> {
  const r = (await db.execute(q)).rows[0] as T | undefined;
  if (r === undefined) throw new Error("insert returned no rows");
  return r;
}

async function emailOnDeal(visibility: "private" | "shared"): Promise<SystemMessage> {
  const sent: SystemMessage[] = [];
  await withTestDb(async (db) => {
    const owner = await seedUser(db, { name: "Olga" });
    const follower = await seedUser(db, { name: "Fred" });
    const ownerBox = await row<{ id: string }>(
      db,
      sql`INSERT INTO email_accounts (user_id, email_address, status)
          VALUES (${owner.id}, 'olga@example.com', 'connected') RETURNING id`,
    );
    await db.execute(
      sql`INSERT INTO email_accounts (user_id, email_address, status)
          VALUES (${follower.id}, 'fred@example.com', 'connected')`,
    );
    await setPreference(
      db,
      follower.id,
      "deal_email_received",
      { inApp: true, email: true },
      new AbortController().signal,
    );
    const { pipeline, stages } = await seedPipelineWithStages(db, ["Open"]);
    const deal = await row<{ id: string }>(
      db,
      sql`INSERT INTO deals (title, pipeline_id, stage_id, owner_id, visibility_level)
          VALUES ('Acme partnership', ${pipeline.id}, ${stages[0]?.id}, ${owner.id}, 'all') RETURNING id`,
    );
    const thread = await row<{ id: string }>(
      db,
      sql`INSERT INTO email_threads (provider_thread_id, account_id, subject, deal_id, visibility)
          VALUES ('t-1', ${ownerBox.id}, 'Secret terms', ${deal.id}, ${visibility}) RETURNING id`,
    );
    const message = await row<{ id: string }>(
      db,
      sql`INSERT INTO email_messages (thread_id, account_id, provider_message_id, direction, from_email, subject)
          VALUES (${thread.id}, ${ownerBox.id}, 'g-1', 'inbound', 'cto@acme.com', 'Secret terms')
          RETURNING id`,
    );
    const [n] = await db
      .insert(notifications)
      .values({
        userId: follower.id,
        type: "deal_email_received",
        entityType: "deal",
        entityId: deal.id,
        actorId: null,
        payload: {
          threadId: thread.id,
          messageId: message.id,
          subject: "Secret terms",
          fromEmail: "cto@acme.com",
        },
      })
      .returning();
    if (n === undefined) throw new Error("notification insert failed");
    await runEmailNotificationJob(db, { notificationId: n.id }, new AbortController().signal, {
      send: (_acct, msg) => {
        sent.push(msg);
        return Promise.resolve(ok({ providerMessageId: "x" }));
      },
    });
  });
  const msg = sent[0];
  if (msg === undefined) throw new Error("no email was sent");
  return msg;
}

describe("deal_email_received email", () => {
  it("leaves out the sender and subject of a private thread the follower cannot read", async () => {
    const msg = await emailOnDeal("private");
    expect(msg.subject).not.toContain("Secret terms");
    expect(msg.bodyText).not.toContain("cto@acme.com");
    expect(msg.bodyText).not.toContain("Secret terms");
    expect(msg.bodyText).toContain("Deal: Acme partnership");
  }, 60_000);

  it("shows the sender and subject of a shared thread on a deal the follower can see", async () => {
    const msg = await emailOnDeal("shared");
    expect(msg.subject).toBe("New email on Acme partnership: Secret terms");
    expect(msg.bodyText).toContain("From: cto@acme.com");
  }, 60_000);
});
