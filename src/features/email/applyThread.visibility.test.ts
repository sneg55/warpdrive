import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { withTestDb } from "@/db/testing";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import type { AuthUser } from "@/features/permissions/types";
import { ok } from "@/types/result";
import { applyParsedMessages } from "./applyMessages";
import { FakeGmailClient } from "./gmailFake";
import type { ParsedMessage } from "./mimeParse";
import { gmailProvider } from "./provider/gmailProvider";
import { getThread } from "./router";
import { seedAccount, seedSentAttempt, threadVisibility } from "./send.visibility.test-helpers";
import { storeOutboundCopy } from "./sendStore";

type TestDb = Parameters<Parameters<typeof withTestDb>[0]>[0];
const signal = new AbortController().signal;
const OWNER_EMAIL = "o@gunsnation.com";
const CLIENT_EMAIL = "jane@acme.com";

const actorOf = (id: string): AuthUser => ({
  id,
  type: "regular",
  isActive: true,
  groupIds: new Set(),
});

function message(patch: Partial<ParsedMessage> = {}): ParsedMessage {
  return {
    providerMessageId: "m1",
    threadId: "t1",
    fromEmail: CLIENT_EMAIL,
    fromName: null,
    toEmails: [OWNER_EMAIL],
    ccEmails: [],
    subject: "Hello",
    snippet: "hi",
    bodyHtml: null,
    bodyText: "body",
    sentAt: new Date("2026-11-01T10:00:00Z"),
    participants: [CLIENT_EMAIL, OWNER_EMAIL],
    attachments: [],
    ...patch,
  };
}

const sentByOwner = (patch: Partial<ParsedMessage> = {}) =>
  message({
    fromEmail: OWNER_EMAIL,
    toEmails: [CLIENT_EMAIL],
    subject: "Between us",
    direction: "outbound",
    ...patch,
  });

async function seedMailbox(db: TestDb) {
  const owner = await seedUser(db, { email: OWNER_EMAIL });
  const accountId = await seedAccount(db, owner.id, OWNER_EMAIL, signal);
  const sync = (...messages: ParsedMessage[]) =>
    applyParsedMessages({ db, accountId, owner: actorOf(owner.id), signal }, messages);
  const visibility = (threadId = "t1") => threadVisibility(db, accountId, threadId, signal);
  return { owner, accountId, sync, visibility };
}

async function seedClient(
  db: TestDb,
  ownerId: string,
  dealLevel: "all" | "owner" | null,
  personLevel: "all" | "owner" = dealLevel === null ? "all" : "owner",
) {
  const person = (
    await db.execute(sql`
      INSERT INTO persons (name, primary_email, owner_id, visibility_level)
      VALUES ('Jane', ${CLIENT_EMAIL}, ${ownerId}, ${personLevel}) RETURNING id
    `)
  ).rows[0] as { id: string };
  if (dealLevel === null) return;
  const { pipeline, stages } = await seedPipelineWithStages(db, ["Open"]);
  await db.execute(sql`
    INSERT INTO deals (title, pipeline_id, stage_id, owner_id, person_id, visibility_level)
    VALUES ('Deal', ${pipeline.id}, ${stages[0]?.id}, ${ownerId}, ${person.id}, ${dealLevel})
  `);
}

async function canRead(db: TestDb, userId: string): Promise<boolean> {
  const row = (await db.execute(sql`SELECT id FROM email_threads`)).rows[0] as { id: string };
  const args = { actor: actorOf(userId), threadId: row.id, allowRemote: false };
  return (await getThread(db, args, signal)).ok;
}

describe("who can read a synced email", () => {
  it.each([
    ["a deal they can see", "all", true],
    ["a deal they cannot see", "owner", false],
    ["a contact they can see", null, true],
  ] as const)("a colleague, when it is linked to %s", async (_name, dealLevel, readable) => {
    await withTestDb(async (db) => {
      const { owner, sync } = await seedMailbox(db);
      await seedClient(db, owner.id, dealLevel);
      const colleague = await seedUser(db);

      await sync(message());

      expect(await canRead(db, owner.id)).toBe(true);
      expect(await canRead(db, colleague.id)).toBe(readable);
    });
  });

  it("a colleague who can see the contact, although they cannot see the deal", async () => {
    await withTestDb(async (db) => {
      const { owner, sync } = await seedMailbox(db);
      await seedClient(db, owner.id, "owner", "all");
      const colleague = await seedUser(db);
      await sync(message());
      expect(await canRead(db, colleague.id)).toBe(true);
    });
  });

  it("only the mailbox owner, when it is linked to nothing", async () => {
    await withTestDb(async (db) => {
      const { owner, sync } = await seedMailbox(db);
      const colleague = await seedUser(db);
      await sync(message());
      expect(await canRead(db, owner.id)).toBe(true);
      expect(await canRead(db, colleague.id)).toBe(false);
    });
  });

  it("only the mailbox owner once the thread is marked private, also after a reply", async () => {
    await withTestDb(async (db) => {
      const { owner, sync, visibility } = await seedMailbox(db);
      await seedClient(db, owner.id, "all");
      const colleague = await seedUser(db);
      await sync(message());
      await db.execute(sql`UPDATE email_threads SET visibility = 'private'`);

      await sync(message({ providerMessageId: "m2" }));

      expect(await visibility()).toBe("private");
      expect(await canRead(db, colleague.id)).toBe(false);
    });
  });
});

const privatePayload = {
  to: [CLIENT_EMAIL],
  subject: "Between us",
  html: "<p>hi</p>",
  trackOpens: false,
  trackLinks: false,
  visibility: "private" as const,
};

const MESSAGE_ID = "<a1.k1@example.com>";

async function privateSend(
  db: TestDb,
  accountId: string,
  a: { recorded?: string; header?: string; startedMinutesAgo?: number; subject?: string } = {},
) {
  const payload = { ...privatePayload, subject: a.subject ?? privatePayload.subject };
  const providerMessageId = a.recorded ?? "unused";
  const id = await seedSentAttempt(db, { accountId, providerMessageId, payload }, signal);
  await db.execute(sql`
    UPDATE email_send_attempts SET
      message_id_header = ${a.header ?? MESSAGE_ID},
      provider_message_id = ${a.recorded ?? null},
      status = ${a.recorded === undefined ? "needs_review" : "sent"},
      send_started_at = now() - make_interval(mins => ${a.startedMinutesAgo ?? 0})
    WHERE id = ${id}
  `);
}

const justSent = (patch: Partial<ParsedMessage> = {}) =>
  sentByOwner({ sentAt: new Date(), messageIdHeader: MESSAGE_ID, ...patch });
const replyFromClient = () =>
  message({ providerMessageId: "m2", subject: "Re: Between us", ancestorIdHeaders: MESSAGE_ID });

describe("an email sent as private that sync sees first", () => {
  it.each<[string, Parameters<typeof privateSend>[2], Partial<ParsedMessage>]>([
    ["by its Message-ID, whatever the subject", { startedMinutesAgo: 9999 }, { subject: "Other" }],
    [
      "by the id the send recorded",
      { recorded: "m1", startedMinutesAgo: 9999 },
      { messageIdHeader: null },
    ],
    [
      "by sender, subject and time when the server rewrote the id",
      {},
      { messageIdHeader: "<x@y>" },
    ],
    [
      "with a subject the mail headers cleaned up",
      { subject: " Between\r\nus " },
      { messageIdHeader: null },
    ],
    ["with no subject", { subject: "" }, { messageIdHeader: null, subject: null }],
    [
      "with a subject that ended in other white space",
      { subject: "Between\tus\u00a0" },
      { messageIdHeader: null },
    ],
  ])("is recognised %s", async (_name, sent, seen) => {
    await withTestDb(async (db) => {
      const { accountId, sync, visibility } = await seedMailbox(db);
      await privateSend(db, accountId, sent);
      await sync(justSent(seen));
      expect(await visibility()).toBe("private");
    });
  });

  it("does not make other emails private", async () => {
    await withTestDb(async (db) => {
      const { accountId, sync, visibility } = await seedMailbox(db);
      await privateSend(db, accountId, { startedMinutesAgo: 300 });
      const other = { messageIdHeader: "<other@example.com>" };
      await sync(
        justSent({ ...other, providerMessageId: "m2", threadId: "t2" }),
        message({ ...other, providerMessageId: "m3", threadId: "t3", subject: "Between us" }),
      );
      await privateSend(db, accountId, { header: "<second@example.com>" });
      await sync(
        justSent({ ...other, providerMessageId: "m4", threadId: "t4", subject: "Something else" }),
        message({
          ...other,
          providerMessageId: "m5",
          threadId: "t5",
          subject: "Between us",
          sentAt: new Date(),
        }),
      );
      for (const thread of ["t2", "t3", "t4", "t5"]) {
        expect([thread, await visibility(thread)]).toEqual([thread, "shared"]);
      }
    });
  });

  it("goes by the Message-ID when a shared email has the same subject", async () => {
    await withTestDb(async (db) => {
      const { accountId, sync, visibility } = await seedMailbox(db);
      await privateSend(db, accountId);
      await privateSend(db, accountId, { header: "<shared@example.com>" });
      await db.execute(sql`
        UPDATE email_send_attempts SET payload = payload || '{"visibility":"shared"}'::jsonb
        WHERE message_id_header = '<shared@example.com>'
      `);
      await sync(justSent({ messageIdHeader: "<shared@example.com>" }));
      expect(await visibility()).toBe("shared");
    });
  });

  it("stores a message whose date or ids make no sense", async () => {
    await withTestDb(async (db) => {
      const { sync, visibility } = await seedMailbox(db);
      await sync(
        message({ sentAt: new Date("+020266-01-01T00:00:00Z") }),
        message({
          providerMessageId: "m2",
          threadId: "t2",
          messageIdHeader: "<\u0000@\\'>",
          ancestorIdHeaders: '{,"@',
        }),
      );
      expect(await visibility("t1")).toBe("shared");
      expect(await visibility("t2")).toBe("shared");
    });
  });

  it("is private in the mailbox of a colleague who was copied in", async () => {
    await withTestDb(async (db) => {
      const { accountId } = await seedMailbox(db);
      const colleague = await seedUser(db, { email: "bob@gunsnation.com" });
      const theirs = await seedAccount(db, colleague.id, "bob@gunsnation.com", signal);
      await privateSend(db, accountId, { recorded: "m1" });
      const syncTheirs = (m: ParsedMessage) =>
        applyParsedMessages({ db, accountId: theirs, owner: actorOf(colleague.id), signal }, [m]);

      await syncTheirs(
        justSent({ providerMessageId: "b1", threadId: "bt1", direction: "inbound" }),
      );
      await syncTheirs({ ...replyFromClient(), providerMessageId: "b2", threadId: "bt2" });

      expect(await threadVisibility(db, theirs, "bt1", signal)).toBe("private");
      expect(await threadVisibility(db, theirs, "bt2", signal)).toBe("private");
    });
  });

  it.each([
    ["names it as its parent", replyFromClient()],
    ["does not", { ...replyFromClient(), ancestorIdHeaders: null }],
  ])("stays private when the client's reply is stored first and %s", async (_name, reply) => {
    await withTestDb(async (db) => {
      const { accountId, sync, visibility } = await seedMailbox(db);
      await privateSend(db, accountId, { recorded: "m1" });
      await sync(reply, justSent());
      expect(await visibility()).toBe("private");
    });
  });

  it("stays shared once its sender shares the thread, also when it is synced again", async () => {
    await withTestDb(async (db) => {
      const { accountId, sync, visibility } = await seedMailbox(db);
      await privateSend(db, accountId, { recorded: "m1" });
      await sync(justSent());
      await db.execute(sql`UPDATE email_threads SET visibility = 'shared'`);
      await sync(justSent(), replyFromClient());
      expect(await visibility()).toBe("shared");
    });
  });

  it("is made private when its own copy is stored after sync shared the thread", async () => {
    await withTestDb(async (db) => {
      const { owner, accountId, sync, visibility } = await seedMailbox(db);
      await sync(sentByOwner());
      expect(await visibility()).toBe("shared");
      const fake = new FakeGmailClient();
      fake.sendImpl = () => ok({ id: "m1", threadId: "t1" });
      fake.messages.set("m1", { id: "m1", threadId: "t1", labelIds: [], snippet: "hi" });

      const stored = await storeOutboundCopy(db, {
        sentByUserId: owner.id,
        accountId,
        fromEmail: OWNER_EMAIL,
        providerMessageId: "m1",
        input: {
          accountId,
          idempotencyKey: crypto.randomUUID(),
          to: [CLIENT_EMAIL],
          subject: "Between us",
          bodyHtml: "<p>hi</p>",
        },
        resolvedTrackingEnabled: false,
        bodyHtml: "<p>hi</p>",
        provider: gmailProvider(fake),
        visibility: "private",
        signal,
      });

      expect(stored.ok).toBe(true);
      expect(await visibility()).toBe("private");
    });
  });
});
