import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb } from "@/test/db";
import { ok } from "@/types/result";
import { seedAccount } from "./send.test-helpers";
import { sendActionResult } from "./sendActionResult";

let ctx: Awaited<ReturnType<typeof makeTestDb>>;
beforeAll(async () => {
  ctx = await makeTestDb();
});
afterAll(async () => {
  await ctx.close();
});

async function failedAttempt(
  errorId: string,
): Promise<{ accountId: string; idempotencyKey: string }> {
  const owner = await seedUser(ctx.db);
  const accountId = await seedAccount(
    ctx.db,
    owner.id,
    AbortSignal.timeout(8000),
    `owner-${randomUUID()}@example.com`,
  );
  const idempotencyKey = randomUUID();
  await ctx.db.execute(sql`
    INSERT INTO email_send_attempts (idempotency_key, message_id_header, account_id, payload, status, error_id)
    VALUES (${idempotencyKey}, ${`<${randomUUID()}@example.com>`}, ${accountId}, '{}'::jsonb, 'failed', ${errorId})
  `);
  return { accountId, idempotencyKey };
}

it("passes a recorded registered error id through to the client", async () => {
  const attempt = await failedAttempt(ERROR_IDS.GMAIL_SEND_REJECTED);
  const r = await sendActionResult(
    ctx.db,
    ok({ status: "failed" }),
    attempt,
    AbortSignal.timeout(8000),
  );
  expect(r).toEqual({ ok: false, error: { id: ERROR_IDS.GMAIL_SEND_REJECTED } });
});

it("reports an unidentified error, not a provider-specific one, when the recorded error id is not registered", async () => {
  const attempt = await failedAttempt("E_LEGACY_999");
  const r = await sendActionResult(
    ctx.db,
    ok({ status: "failed" }),
    attempt,
    AbortSignal.timeout(8000),
  );
  expect(r).toEqual({ ok: false, error: { id: ERROR_IDS.UI_ERROR_UNIDENTIFIED } });
});
