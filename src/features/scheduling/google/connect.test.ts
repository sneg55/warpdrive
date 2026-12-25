import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { CALENDAR_SCOPES } from "@/constants/scheduling";
import type { Db } from "@/db/client";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { hasCalendarScopes, readCalendarConnection } from "./connect";

const signal = new AbortController().signal;
const granted = JSON.stringify(CALENDAR_SCOPES);

describe("hasCalendarScopes", () => {
  it("needs both calendar scopes", () => {
    expect(hasCalendarScopes([...CALENDAR_SCOPES, "other"])).toBe(true);
    expect(hasCalendarScopes([CALENDAR_SCOPES[0]])).toBe(false);
    expect(hasCalendarScopes([CALENDAR_SCOPES[1]])).toBe(false);
  });

  it("treats a stored value that is not a list of strings as not granted", () => {
    expect(hasCalendarScopes(CALENDAR_SCOPES.join(" "))).toBe(false);
    expect(hasCalendarScopes(null)).toBe(false);
  });
});

async function seedPersonal(db: Db, status: string, scopes: string): Promise<[string, string]> {
  const user = await seedUser(db);
  const res = await db.execute(sql`
    INSERT INTO email_accounts (user_id, email_address, scopes, status)
    VALUES (${user.id}, ${user.email}, ${scopes}::jsonb, ${status}) RETURNING id`);
  return [user.id, (res.rows[0] as { id: string }).id];
}

describe("readCalendarConnection", () => {
  it("is ready for a connected personal Gmail mailbox holding both scopes", async () => {
    await withTestDb(async (db) => {
      const [userId, accountId] = await seedPersonal(db, "connected", granted);
      expect(await readCalendarConnection(db, userId, signal)).toEqual({
        state: "ready",
        accountId,
      });
    });
  });

  it("needs permission when one calendar scope was unticked", async () => {
    await withTestDb(async (db) => {
      const [userId] = await seedPersonal(db, "connected", JSON.stringify([CALENDAR_SCOPES[0]]));
      expect(await readCalendarConnection(db, userId, signal)).toEqual({
        state: "needs_permission",
      });
    });
  });

  for (const status of ["disconnected", "error"]) {
    it(`needs Gmail when the mailbox is ${status}, whatever its scopes`, async () => {
      await withTestDb(async (db) => {
        const [userId] = await seedPersonal(db, status, granted);
        expect(await readCalendarConnection(db, userId, signal)).toEqual({ state: "needs_gmail" });
      });
    });
  }

  it("needs Gmail for an IMAP mailbox", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      await db.execute(sql`
        INSERT INTO email_accounts
          (user_id, email_address, scopes, status, provider, provider_base_url, provider_credentials_enc)
        VALUES (${user.id}, ${user.email}, ${granted}::jsonb, 'connected', 'imap', 'imap.example.com', '\\x01'::bytea)`);
      expect(await readCalendarConnection(db, user.id, signal)).toEqual({ state: "needs_gmail" });
    });
  });

  it("does not count a team mailbox the user connected", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      await db.execute(sql`
        INSERT INTO email_accounts (kind, email_address, connected_by_user_id, scopes, status)
        VALUES ('team', 'sales@example.com', ${user.id}, ${granted}::jsonb, 'connected')`);
      expect(await readCalendarConnection(db, user.id, signal)).toEqual({ state: "needs_gmail" });
    });
  });
});
