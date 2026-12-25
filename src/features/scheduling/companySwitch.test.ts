import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import type { PermSetUser } from "@/features/permissions/effective";
import { updateSettings } from "@/features/settings/settingsRepo";
import { makeTestDb, type TestDb } from "@/test/db";

const harness = vi.hoisted(() => ({ db: null as unknown, actor: null as unknown }));
vi.mock("@/server/trpc/context", () => ({
  createContext: () => Promise.resolve({ actor: harness.actor, db: harness.db }),
}));
vi.mock("@/features/identity/actions/shared", () => ({
  guardCsrf: () => Promise.resolve({ ok: true }),
}));

import {
  connectCalendarStartAction,
  createLinkAction,
  deleteLinkAction,
  shareLinkAction,
  updateLinkAction,
} from "./actions";
import { book } from "./book";
import { at, bookingRequest, startBoss } from "./bookingFixtures.test-helpers";
import { generalInput, seedOwner, signal, typeId } from "./linkFixtures.test-helpers";
import { createLink } from "./linksRepo";
import { cancelBooking, rescheduleBooking } from "./manage";
import { managedSlots } from "./managedSlots";
import { bookedMeeting } from "./manageFixtures.test-helpers";
import { loadPublicLink } from "./publicLink";

let h: TestDb;
let queue: Awaited<ReturnType<typeof startBoss>>;
let meeting: string;

beforeAll(async () => {
  h = await makeTestDb();
  harness.db = h.db;
  queue = await startBoss(h.url);
  meeting = await typeId(h.db);
}, 60_000);
afterAll(async () => {
  await queue.stop();
  await h.close();
});

const turn = (schedulerEnabled: boolean) => updateSettings(h.db, { schedulerEnabled }, signal);
const idOf = (r: { ok: true } | { ok: false; error: { id: string } }) => (r.ok ? "ok" : r.error.id);

beforeEach(() => turn(true));
afterEach(() => turn(true));

describe("with the scheduler turned off", () => {
  it("closes booking links to the public and opens them again when it is back on", async () => {
    const { share, deps } = await bookedMeeting(h.db, meeting);
    await turn(false);
    expect(idOf(await loadPublicLink(h.db, share.token, signal))).toBe(ERROR_IDS.SCHED_UNAVAILABLE);
    const next = bookingRequest({ start: at("12:00") });
    expect(idOf(await book(h.db, deps, share.token, next, signal))).toBe(
      ERROR_IDS.SCHED_UNAVAILABLE,
    );
    await turn(true);
    expect(idOf(await book(h.db, deps, share.token, next, signal))).toBe("ok");
  });

  it("lets an invitee cancel a booked meeting but not move it", async () => {
    const { deps, manageToken } = await bookedMeeting(h.db, meeting);
    await turn(false);
    const range = { start: new Date(at("00:00")), end: new Date(at("23:00")) };
    expect(idOf(await managedSlots(h.db, deps, { manageToken, range }, signal))).toBe(
      ERROR_IDS.SCHED_UNAVAILABLE,
    );
    const move = { manageToken, start: at("14:00") };
    expect(idOf(await rescheduleBooking(h.db, deps, move, signal))).toBe(
      ERROR_IDS.SCHED_UNAVAILABLE,
    );
    expect(await cancelBooking(h.db, deps, manageToken, signal)).toMatchObject({
      ok: true,
      value: { changed: true, booking: { status: "cancelled" } },
    });
  });

  it("stops a booking and a move that were waiting for Google when it was turned off", async () => {
    const { share, deps, calendar, manageToken } = await bookedMeeting(h.db, meeting);
    const answer = calendar.freeBusy.bind(calendar);
    calendar.freeBusy = async (...asked) => {
      await turn(false);
      return answer(...asked);
    };
    const next = bookingRequest({ start: at("12:00") });
    expect(idOf(await book(h.db, deps, share.token, next, signal))).toBe(
      ERROR_IDS.SCHED_UNAVAILABLE,
    );
    await turn(true);
    const move = { manageToken, start: at("14:00") };
    expect(idOf(await rescheduleBooking(h.db, deps, move, signal))).toBe(
      ERROR_IDS.SCHED_UNAVAILABLE,
    );
  });

  it("refuses to connect, create, edit or share, and still deletes", async () => {
    const owner: PermSetUser = await seedOwner(h.db);
    harness.actor = owner;
    const input = generalInput(meeting);
    const link = await createLink(h.db, owner, input, signal);
    if (!link.ok) throw link.error;
    const { id } = link.value;
    await turn(false);

    const refused = [
      await connectCalendarStartAction("t"),
      await createLinkAction(input, "t"),
      await updateLinkAction({ id, input }, "t"),
      await shareLinkAction({ linkId: id, dealId: null, personId: null }, "t"),
    ];
    expect(refused.map(idOf)).toEqual(refused.map(() => ERROR_IDS.SCHED_SWITCHED_OFF));
    expect(idOf(await deleteLinkAction({ id }, "t"))).toBe("ok");
  });
});
