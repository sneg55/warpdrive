import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { seedUser } from "@/db/testing/factories";
import { updateSettings } from "@/features/settings/settingsRepo";
import type { AppContext } from "@/server/trpc/context";
import { createCaller } from "@/server/trpc/root";
import { makeTestDb } from "@/test/db";
import { actorFor, generalInput, seedOwner, signal, typeId } from "./linkFixtures.test-helpers";
import { createLink } from "./linksRepo";

let h: Awaited<ReturnType<typeof makeTestDb>>;

beforeAll(async () => {
  h = await makeTestDb();
}, 60_000);
afterAll(async () => {
  await h.close();
});

function callerFor(userId: string) {
  const actor = actorFor(userId) as unknown as AppContext["actor"];
  return createCaller({ db: h.db, actor, session: { userId, sessionId: "s" } }).scheduling;
}

const at = (day: number) => new Date(Date.UTC(2030, 0, day)).toISOString();
const busyBetween = (from: number, to: number) => ({
  range: { from: at(from), to: at(to) },
  linkId: null,
});

describe("scheduling router", () => {
  it("lists and opens only the viewer's links", async () => {
    const owner = await seedOwner(h.db);
    const other = await seedOwner(h.db);
    const link = await createLink(h.db, owner, generalInput(await typeId(h.db)), signal);
    if (!link.ok) throw new Error(link.error.id);

    expect((await callerFor(owner.id).links()).map((l) => l.id)).toEqual([link.value.id]);
    expect(await callerFor(owner.id).link({ id: link.value.id })).toMatchObject({
      meetingName: "Intro call",
    });
    expect(await callerFor(other.id).links()).toEqual([]);
    await expect(callerFor(other.id).link({ id: link.value.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: ERROR_IDS.SCHED_LINK_NOT_FOUND,
    });
  });

  it("answers connection, unsent and busy for a user with no mailbox", async () => {
    const caller = callerFor((await seedUser(h.db)).id);

    expect(await caller.connection()).toEqual({
      state: "needs_gmail",
      reason: "no_mailbox",
      problem: null,
    });
    expect(await caller.unsent()).toEqual({ count: 0 });
    expect(await caller.ownerBusy(busyBetween(1, 43))).toEqual({
      warpdrive: [],
      google: [],
      problem: ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED,
    });
  });

  it("tells anyone signed in the company name a new link starts with", async () => {
    const caller = callerFor((await seedUser(h.db)).id);

    await updateSettings(h.db, { companyName: null }, signal);
    expect(await caller.linkDefaults()).toEqual({ companyName: null });
    await updateSettings(h.db, { companyName: "Acme" }, signal);
    expect(await caller.linkDefaults()).toEqual({ companyName: "Acme" });
  });

  it("refuses a busy range over 42 days or running backwards", async () => {
    const caller = callerFor((await seedUser(h.db)).id);
    const bad = { code: "BAD_REQUEST" };

    await expect(caller.ownerBusy(busyBetween(1, 44))).rejects.toMatchObject(bad);
    await expect(caller.ownerBusy(busyBetween(2, 1))).rejects.toMatchObject(bad);
  });

  it("refuses a signed-out caller", async () => {
    const caller = createCaller({ db: h.db, actor: null, session: null }).scheduling;
    await expect(caller.links()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});
