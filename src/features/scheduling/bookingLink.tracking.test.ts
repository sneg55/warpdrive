import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { env } from "@/config/env";
import { withTestDb } from "@/db/testing";
import { sanitizeAuthorHtml } from "@/features/email/sanitizeHtml";
import { applyTrackingAndSignature } from "@/features/email/sendHelpers";
import { recordClick } from "@/features/email/tracking";

const signal = () => new AbortController().signal;
const BOOKING_URL = `${env.BASE_URL}/book/${"a_B-9".repeat(8)}xyz`;
const ANCHOR = `<p><a target="_blank" rel="noopener noreferrer" href="${BOOKING_URL}">Intro call</a></p>`;

function hrefOf(html: string): string {
  return /href="([^"]+)"/.exec(html)?.[1] ?? "";
}

describe("a booking link in an email", () => {
  it("leaves the sanitizer unchanged", () => {
    expect(hrefOf(sanitizeAuthorHtml(ANCHOR))).toBe(BOOKING_URL);
  });

  it("still ends on the booking page when its clicks are tracked", async () => {
    await withTestDb(async (db) => {
      const user = await db.execute(
        sql`INSERT INTO users (email, name) VALUES ('o@x.test','O') RETURNING id`,
      );
      const userId = (user.rows[0] as { id: string }).id;
      const account = await db.execute(
        sql`INSERT INTO email_accounts (user_id, email_address) VALUES (${userId},'o@x.test') RETURNING id`,
      );
      const attempt = await db.execute(sql`
        INSERT INTO email_send_attempts (idempotency_key, message_id_header, account_id, payload)
        VALUES (gen_random_uuid(), 'h1', ${(account.rows[0] as { id: string }).id}, '{"html":""}'::jsonb)
        RETURNING id
      `);
      const sent = await applyTrackingAndSignature(db, {
        attemptId: (attempt.rows[0] as { id: string }).id,
        actorId: userId,
        sanitizedBody: sanitizeAuthorHtml(ANCHOR),
        signatureId: undefined,
        trackOpens: false,
        trackLinks: true,
        recipient: "you@y.test",
        signal: signal(),
      });
      if (!sent.ok) throw sent.error;

      const tracked = hrefOf(sent.value);
      expect(tracked.startsWith(`${env.BASE_URL}/t/click/`)).toBe(true);
      const token = tracked.slice(tracked.lastIndexOf("/") + 1);
      expect(await recordClick(db, token, "test", signal())).toBe(BOOKING_URL);
    });
  });
});
