import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { activities, type schedulingBookings, userPreferences } from "@/db/schema";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb } from "@/test/db";
import { err, ok } from "@/types/result";
import { createFakeCalendar } from "./calendarFake.test-helpers";
import { calendarStatus, countUnsentInvites, ownerBusyTimes } from "./calendarReads";
import type { ResolveCalendar } from "./google/client";
import {
  generalInput,
  inDays,
  insertBooking,
  seedOwner,
  signal,
  typeId,
} from "./linkFixtures.test-helpers";
import { createLink } from "./linksRepo";

let h: Awaited<ReturnType<typeof makeTestDb>>;
let meeting: string;

beforeAll(async () => {
  h = await makeTestDb();
  meeting = await typeId(h.db);
}, 60_000);
afterAll(async () => {
  await h.close();
});

const hours = (n: number) => new Date(Date.now() + n * 3_600_000);

function fake() {
  const calendar = createFakeCalendar();
  const resolve: ResolveCalendar = () => Promise.resolve(ok(calendar));
  return { calendar, resolve };
}

const NOBODY = "00000000-0000-4000-8000-000000000002";
const configured = (resolve: ResolveCalendar) => ({ resolve, googleConfigured: true });

async function seedImap(userId: string, status: string) {
  await h.db.execute(sql`
    INSERT INTO email_accounts
      (user_id, email_address, status, provider, provider_base_url, provider_credentials_enc)
    VALUES (${userId}, ${`${userId}@example.com`}, ${status}, 'imap', 'imap.example.com', '\\x01'::bytea)`);
}

describe("calendarStatus", () => {
  it("asks Google about the next 24 hours on every load when ready", async () => {
    const owner = await seedOwner(h.db);
    const { calendar, resolve } = fake();
    vi.useFakeTimers({ toFake: ["Date"] });

    try {
      expect(await calendarStatus(h.db, configured(resolve), owner.id, signal)).toEqual({
        state: "ready",
        problem: null,
      });
      calendar.failNext(
        "freeBusy",
        new AppError(ERROR_IDS.SCHED_CALENDAR_API_DISABLED, "disabled"),
      );
      expect(await calendarStatus(h.db, configured(resolve), owner.id, signal)).toEqual({
        state: "ready",
        problem: ERROR_IDS.SCHED_CALENDAR_API_DISABLED,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not ask Google when there is nothing connected", async () => {
    const { calendar, resolve } = fake();

    expect(await calendarStatus(h.db, configured(resolve), NOBODY, signal)).toEqual({
      state: "needs_gmail",
      reason: "no_mailbox",
      problem: null,
    });
    expect(calendar.calls).toEqual([]);
  });

  it.each(["connected", "disconnected"])("names a %s IMAP mailbox", async (status) => {
    const user = await seedUser(h.db);
    await seedImap(user.id, status);

    expect(await calendarStatus(h.db, configured(fake().resolve), user.id, signal)).toEqual({
      state: "needs_gmail",
      reason: "imap",
      problem: null,
    });
  });

  it("puts a server without Google before the kind of mailbox", async () => {
    const user = await seedUser(h.db);
    await seedImap(user.id, "connected");
    const setup = { resolve: fake().resolve, googleConfigured: false };

    for (const id of [user.id, NOBODY]) {
      expect(await calendarStatus(h.db, setup, id, signal)).toMatchObject({
        reason: "google_not_configured",
      });
    }
  });

  it("does not take a disconnected Gmail mailbox for an IMAP one", async () => {
    const owner = await seedOwner(h.db);
    await h.db.execute(
      sql`UPDATE email_accounts SET status = 'disconnected' WHERE user_id = ${owner.id}`,
    );

    expect(await calendarStatus(h.db, configured(fake().resolve), owner.id, signal)).toMatchObject({
      reason: "no_mailbox",
    });
  });
});

describe("countUnsentInvites", () => {
  it("counts the viewer's future invites and removals that failed", async () => {
    const owner = await seedOwner(h.db);
    const other = await seedOwner(h.db);
    const link = await createLink(h.db, owner, generalInput(meeting), signal);
    if (!link.ok) throw new Error(link.error.id);
    const linkId = link.value.id;
    async function book(patch: Partial<typeof schedulingBookings.$inferInsert>, due = hours(24)) {
      await insertBooking(h.db, {
        linkId,
        hostId: owner.id,
        typeId: meeting,
        dueAt: due,
        googleStatus: "failed",
        ...patch,
      });
    }
    await book({});
    await book({ googleStatus: "synced" });
    await book({ googleStatus: "pending" });
    await book({ status: "cancelled" });
    await book({ hostId: other.id });
    await book({}, hours(-1));

    expect(await countUnsentInvites(h.db, owner.id, signal)).toEqual({ count: 2 });
  });
});

describe("ownerBusyTimes", () => {
  it("gives the viewer's own activities and Google blocks as ISO intervals", async () => {
    const owner = await seedOwner(h.db);
    const other = await seedOwner(h.db);
    await h.db.insert(userPreferences).values({ userId: owner.id, timezone: "UTC" });
    const start = hours(2);
    for (const user of [owner, other]) {
      await h.db.insert(activities).values({
        typeId: meeting,
        subject: "busy",
        ownerId: user.id,
        assigneeId: user.id,
        dueAt: start,
        durationMinutes: 60,
      });
    }
    const { calendar, resolve } = fake();
    calendar.busy.push({ start: hours(5), end: hours(6) });

    const r = await ownerBusyTimes(
      h.db,
      resolve,
      { userId: owner.id, range: { start: new Date(), end: hours(24) }, linkId: null },
      signal,
    );

    expect(r).toEqual({
      warpdrive: [
        {
          start: start.toISOString(),
          end: new Date(start.getTime() + 3_600_000).toISOString(),
        },
      ],
      google: [
        {
          start: calendar.busy[0]?.start.toISOString(),
          end: calendar.busy[0]?.end.toISOString(),
        },
      ],
      problem: null,
    });
  });

  it("keeps warpdrive times and names the problem when Google fails", async () => {
    const owner = await seedOwner(h.db);
    await h.db.insert(activities).values({
      typeId: meeting,
      subject: "b",
      ownerId: owner.id,
      assigneeId: owner.id,
      dueAt: new Date(inDays(1)),
    });
    const resolve: ResolveCalendar = () =>
      Promise.resolve(err(new AppError(ERROR_IDS.SCHED_CALENDAR_DENIED, "denied")));

    const r = await ownerBusyTimes(
      h.db,
      resolve,
      { userId: owner.id, range: { start: new Date(), end: new Date(inDays(2)) }, linkId: null },
      signal,
    );

    expect(r.warpdrive).toHaveLength(1);
    expect(r).toMatchObject({ google: [], problem: ERROR_IDS.SCHED_CALENDAR_DENIED });
  });
});
