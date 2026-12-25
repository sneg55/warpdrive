import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { applyParsedMessages } from "./applyMessages";
import type { ParsedMessage } from "./mimeParse";
import { applySendOutcome } from "./outboxOutcome";
import { seedAccount, seedSentAttempt, threadVisibility } from "./send.visibility.test-helpers";

type TestDb = Parameters<Parameters<typeof withTestDb>[0]>[0];
const signal = new AbortController().signal;
const SENDER = "o@gunsnation.com";
const CLIENT = "jane@acme.com";
const REAL_ID = "<set-by-the-server@mail.example>";
const SUBJECT = "Between us";

function message(patch: Partial<ParsedMessage>): ParsedMessage {
  return {
    providerMessageId: "m1",
    threadId: "t1",
    fromEmail: SENDER,
    fromName: null,
    toEmails: [CLIENT],
    ccEmails: [],
    subject: SUBJECT,
    snippet: "hi",
    bodyHtml: null,
    bodyText: "body",
    sentAt: new Date(),
    participants: [SENDER, CLIENT],
    attachments: [],
    messageIdHeader: REAL_ID,
    ...patch,
  };
}

const replyAddingTheColleague = message({
  providerMessageId: "b1",
  threadId: "bt1",
  fromEmail: CLIENT,
  subject: `Re: ${SUBJECT}`,
  messageIdHeader: "<reply@acme.com>",
  ancestorIdHeaders: REAL_ID,
});

async function mailboxes(db: TestDb) {
  const sender = await seedUser(db, { email: SENDER });
  const colleague = await seedUser(db, { email: "bob@gunsnation.com" });
  return {
    senders: await seedAccount(db, sender.id, SENDER, signal),
    colleagues: await seedAccount(db, colleague.id, "bob@gunsnation.com", signal),
  };
}

async function attempt(
  db: TestDb,
  accountId: string,
  a: { visibility: "private" | "shared"; recordedId: string | null },
): Promise<string> {
  const payload = {
    to: [CLIENT],
    subject: SUBJECT,
    html: "<p>hi</p>",
    trackOpens: false,
    trackLinks: false,
    visibility: a.visibility,
  };
  const id = await seedSentAttempt(db, { accountId, providerMessageId: "x", payload }, signal);
  await db.execute(sql`
    UPDATE email_send_attempts
    SET provider_message_id = ${a.recordedId}, send_started_at = now()
    WHERE id = ${id}
  `);
  return id;
}

const sync = (db: TestDb, accountId: string, seen: ParsedMessage) =>
  applyParsedMessages({ db, accountId, signal }, [seen]);

describe("a private email whose Message-ID the mail server replaced", () => {
  it.each([
    ["the provider's id", "m1"],
    ["sender, subject and time", null],
  ])("keeps a reply private for a colleague once sync matched it by %s", async (_name, id) => {
    await withTestDb(async (db) => {
      const { senders, colleagues } = await mailboxes(db);
      await attempt(db, senders, { visibility: "private", recordedId: id });

      await sync(db, senders, message({ direction: "outbound" }));
      await sync(db, colleagues, replyAddingTheColleague);

      expect(await threadVisibility(db, colleagues, "bt1", signal)).toBe("private");
    });
  });

  it("keeps a reply private when the provider named the id on sending", async () => {
    await withTestDb(async (db) => {
      const { senders, colleagues } = await mailboxes(db);
      const attemptId = await attempt(db, senders, { visibility: "private", recordedId: null });
      await db.execute(sql`UPDATE email_send_attempts SET status = 'sending'`);

      const settled = await applySendOutcome(db, {
        attemptId,
        resendStartedAt: null,
        idempotentSend: true,
        run: { accountId: senders, idempotencyKey: "k", signal, now: Date.now(), windowMs: 1 },
        outcome: {
          kind: "sent",
          providerMessageId: "m1",
          providerThreadId: "t1",
          messageIdHeader: "set-by-the-server@mail.example",
        },
      });
      expect(settled.ok).toBe(true);
      await sync(db, colleagues, replyAddingTheColleague);

      expect(await threadVisibility(db, colleagues, "bt1", signal)).toBe("private");
    });
  });

  it("does not take over the id of another email with the same subject", async () => {
    await withTestDb(async (db) => {
      const { senders, colleagues } = await mailboxes(db);
      await attempt(db, senders, { visibility: "private", recordedId: "m1" });

      await sync(db, senders, message({ providerMessageId: "from-gmail", direction: "outbound" }));
      await sync(db, colleagues, replyAddingTheColleague);

      expect(await threadVisibility(db, colleagues, "bt1", signal)).toBe("shared");
    });
  });

  it("guesses the send that has no provider id yet, and corrects a wrong guess", async () => {
    await withTestDb(async (db) => {
      const { senders } = await mailboxes(db);
      const known = await attempt(db, senders, { visibility: "private", recordedId: "m0" });
      const open = await attempt(db, senders, { visibility: "private", recordedId: null });
      const idOf = async (id: string) =>
        (
          await db.execute(
            sql`SELECT sent_message_id_header AS h FROM email_send_attempts WHERE id = ${id}`,
          )
        ).rows[0]?.h;

      await sync(db, senders, message({ direction: "outbound" }));
      expect([await idOf(known), await idOf(open)]).toEqual([null, REAL_ID]);

      await db.execute(
        sql`UPDATE email_send_attempts SET provider_message_id = 'm2' WHERE id = ${open}`,
      );
      const own = {
        providerMessageId: "m2",
        threadId: "t2",
        messageIdHeader: "<its-own@mail.example>",
      };
      await sync(db, senders, message({ ...own, direction: "outbound" }));
      expect(await idOf(open)).toBe("<its-own@mail.example>");
    });
  });

  it("does not learn an id from a copy in someone else's mailbox", async () => {
    await withTestDb(async (db) => {
      const { senders, colleagues } = await mailboxes(db);
      await attempt(db, senders, { visibility: "private", recordedId: null });
      await sync(db, colleagues, message({ direction: "inbound" }));
      const stored = await db.execute(sql`SELECT sent_message_id_header FROM email_send_attempts`);
      expect(stored.rows).toEqual([{ sent_message_id_header: null }]);
    });
  });
});

it("goes by the provider's id when a private email has the same subject", async () => {
  await withTestDb(async (db) => {
    const { senders } = await mailboxes(db);
    await attempt(db, senders, { visibility: "private", recordedId: null });
    await attempt(db, senders, { visibility: "shared", recordedId: "m1" });
    await sync(db, senders, message({ direction: "outbound" }));
    expect(await threadVisibility(db, senders, "t1", signal)).toBe("shared");
  });
});
