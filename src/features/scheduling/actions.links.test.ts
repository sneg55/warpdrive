import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { schedulingBookings } from "@/db/schema";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb } from "@/test/db";

const harness = vi.hoisted(() => ({
  db: null as unknown,
  actor: null as unknown,
  csrfOk: true,
}));

vi.mock("@/server/trpc/context", () => ({
  createContext: () => Promise.resolve({ actor: harness.actor, db: harness.db }),
}));
vi.mock("@/features/identity/actions/shared", () => ({
  guardCsrf: () => Promise.resolve({ ok: harness.csrfOk }),
}));

import {
  createLinkAction,
  deleteLinkAction,
  resendUnsentAction,
  shareLinkAction,
  upcomingMeetingsAction,
  updateLinkAction,
} from "./actions";
import {
  actorFor,
  generalInput,
  inDays,
  insertBooking,
  seedOwner,
  signal,
  typeId,
} from "./linkFixtures.test-helpers";
import { createLink } from "./linksRepo";
import { recordFixtures } from "./recordFixtures.test-helpers";

let h: Awaited<ReturnType<typeof makeTestDb>>;

beforeAll(async () => {
  h = await makeTestDb();
  harness.db = h.db;
}, 60_000);
afterAll(async () => {
  await h.close();
});
beforeEach(() => {
  harness.csrfOk = true;
  harness.actor = null;
});

const nowhere = "00000000-0000-4000-8000-000000000003";
const calls = () => {
  const input = generalInput(nowhere);
  return [
    createLinkAction(input, "t"),
    updateLinkAction({ id: nowhere, input }, "t"),
    deleteLinkAction({ id: nowhere }, "t"),
    shareLinkAction({ linkId: nowhere, dealId: null, personId: null }, "t"),
    resendUnsentAction("t"),
    upcomingMeetingsAction({ activityIds: [nowhere] }, "t"),
  ];
};

async function rejectWritesTo(db: Db, tables: string[]): Promise<void> {
  await db.execute(sql`
    CREATE FUNCTION probe_reject() RETURNS trigger LANGUAGE plpgsql
    AS 'BEGIN RAISE EXCEPTION ''probe''; END'`);
  for (const table of tables) {
    await db.execute(sql`
      CREATE TRIGGER probe_reject BEFORE INSERT OR UPDATE ON ${sql.identifier(table)}
      FOR EACH ROW EXECUTE FUNCTION probe_reject()`);
  }
}

describe("link actions", () => {
  it("creates, edits, shares and deletes a link", async () => {
    harness.actor = await seedOwner(h.db);
    const input = generalInput(await typeId(h.db));

    const created = await createLinkAction(input, "t");
    if (!created.ok) throw new Error(created.error.id);
    const { id, url } = created.value;
    expect(created.value).toEqual({
      id,
      name: "Intro call",
      url: expect.stringContaining("/book/"),
    });
    const renamed = { ...input, meetingName: " Demo " };
    const renamedUrl = url.replace("/intro-call-", "/demo-");
    expect(renamedUrl).not.toBe(url);
    expect(await updateLinkAction({ id, input: renamed }, "t")).toEqual({
      ok: true,
      value: { id, name: "Demo", url: renamedUrl },
    });
    const shared = await shareLinkAction({ linkId: id, dealId: null, personId: null }, "t");
    expect(shared).toEqual({ ok: true, value: { url: renamedUrl } });
    expect(await deleteLinkAction({ id }, "t")).toEqual({ ok: true, value: { id } });
  });

  it("queues only the caller's unsent invites again and says how many", async () => {
    const owner = await seedOwner(h.db);
    const other = await seedOwner(h.db);
    const type = await typeId(h.db);
    for (const host of [owner, owner, other]) {
      const link = await createLink(h.db, host, generalInput(type), signal);
      if (!link.ok) throw new Error(link.error.id);
      const booking = { linkId: link.value.id, hostId: host.id, typeId: type };
      await insertBooking(h.db, {
        ...booking,
        dueAt: new Date(inDays(1)),
        googleStatus: "failed",
      });
    }
    harness.actor = owner;

    expect(await resendUnsentAction("t")).toEqual({ ok: true, value: { queued: 2, failed: 0 } });

    const failed = await h.db
      .select({ hostId: schedulingBookings.hostId })
      .from(schedulingBookings)
      .where(eq(schedulingBookings.googleStatus, "failed"));
    expect(failed).toEqual([{ hostId: other.id }]);
  });

  it("does not queue invites while there is no calendar to send them to", async () => {
    harness.actor = actorFor((await seedUser(h.db)).id);

    expect(await resendUnsentAction("t")).toEqual({
      ok: false,
      error: { id: ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED },
    });
  });

  it("answers a malformed id with an id instead of throwing", async () => {
    harness.actor = await seedOwner(h.db);
    const invalid = { ok: false, error: { id: ERROR_IDS.SCHED_INPUT_INVALID } };

    expect(await deleteLinkAction({ id: "nope" }, "t")).toEqual(invalid);
    expect(await updateLinkAction({ id: "nope", input: generalInput(nowhere) }, "t")).toEqual(
      invalid,
    );
    expect(await shareLinkAction({ linkId: nowhere, dealId: "nope", personId: null }, "t")).toEqual(
      invalid,
    );
  });

  it("answers a write that throws with an id instead of throwing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const own = await makeTestDb();
    const owner = await seedOwner(own.db);
    const input = generalInput(await typeId(own.db));
    const link = await createLink(own.db, owner, input, signal);
    if (!link.ok) throw new Error(link.error.id);
    const { id } = link.value;
    const personId = await (await recordFixtures(own.db)).person({ ownerId: owner.id });
    await rejectWritesTo(own.db, ["scheduling_links", "scheduling_shares"]);
    harness.db = own.db;
    harness.actor = owner;

    try {
      for (const write of [
        () => createLinkAction(input, "t"),
        () => updateLinkAction({ id, input }, "t"),
        () => deleteLinkAction({ id }, "t"),
        () => shareLinkAction({ linkId: id, dealId: null, personId }, "t"),
      ]) {
        expect(await write()).toEqual({ ok: false, error: { id: ERROR_IDS.DB_WRITE_FAILED } });
      }
    } finally {
      harness.db = h.db;
      vi.restoreAllMocks();
      await own.close();
    }
  });

  it("refuses a failed CSRF check and a signed-out caller", async () => {
    harness.csrfOk = false;
    for (const r of await Promise.all(calls())) {
      expect(r).toEqual({ ok: false, error: { id: ERROR_IDS.AUTH_CSRF } });
    }
    harness.csrfOk = true;
    for (const r of await Promise.all(calls())) {
      expect(r).toEqual({ ok: false, error: { id: ERROR_IDS.AUTH_SESSION_DEAD } });
    }
  });
});
