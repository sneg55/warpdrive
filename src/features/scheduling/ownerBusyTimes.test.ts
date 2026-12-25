import { afterAll, beforeAll, expect, it } from "vitest";
import { makeTestDb } from "@/test/db";
import { ok } from "@/types/result";
import { createFakeCalendar } from "./calendarFake.test-helpers";
import { ownerBusyTimes } from "./calendarReads";
import {
  inDays,
  insertBooking,
  seedOwner,
  signal,
  specificInput,
  typeId,
} from "./linkFixtures.test-helpers";
import { createLink } from "./linksRepo";

let h: Awaited<ReturnType<typeof makeTestDb>>;

beforeAll(async () => {
  h = await makeTestDb();
}, 60_000);
afterAll(async () => {
  await h.close();
});

const HALF_HOUR_MS = 1_800_000;
const start = new Date(inDays(3));
const end = new Date(start.getTime() + HALF_HOUR_MS);
const meeting = { start: start.toISOString(), end: end.toISOString() };

async function bookedLink(status: "booked" | "cancelled" = "booked") {
  const owner = await seedOwner(h.db);
  const type = await typeId(h.db);
  const link = await createLink(h.db, owner, specificInput(type), signal);
  if (!link.ok) throw new Error(link.error.id);
  const linkId = link.value.id;
  await insertBooking(h.db, { linkId, hostId: owner.id, typeId: type, dueAt: start, status });
  return { owner, linkId };
}

async function busyFor(userId: string, linkId: string | null) {
  const calendar = createFakeCalendar();
  const later = { start: new Date(inDays(4)), end: new Date(inDays(5)) };
  calendar.busy.push({ start, end }, later);
  const range = { start: new Date(), end: new Date(inDays(7)) };
  const { warpdrive, google } = await ownerBusyTimes(
    h.db,
    () => Promise.resolve(ok(calendar)),
    { userId, range, linkId },
    signal,
  );
  return { warpdrive, google: google.filter((block) => block.start === meeting.start) };
}

it("leaves the edited link's own booked meeting out of both calendars", async () => {
  const { owner, linkId } = await bookedLink();

  expect(await busyFor(owner.id, linkId)).toEqual({ warpdrive: [], google: [] });
  expect(await busyFor(owner.id, null)).toEqual({ warpdrive: [meeting], google: [meeting] });
});

it("keeps what another link booked, and what another user's link booked", async () => {
  const mine = await bookedLink();
  const theirs = await bookedLink();

  expect((await busyFor(mine.owner.id, theirs.linkId)).google).toEqual([meeting]);
  expect((await busyFor(mine.owner.id, theirs.linkId)).warpdrive).toEqual([meeting]);
});

it("keeps what the same owner's other link booked", async () => {
  const { owner, linkId } = await bookedLink();
  const type = await typeId(h.db);
  const other = await createLink(h.db, owner, specificInput(type), signal);
  if (!other.ok) throw new Error(other.error.id);
  const booking = { linkId: other.value.id, hostId: owner.id, typeId: type };
  const dueAt = new Date(inDays(4));
  await insertBooking(h.db, { ...booking, dueAt });
  const otherMeeting = {
    start: dueAt.toISOString(),
    end: new Date(dueAt.getTime() + HALF_HOUR_MS).toISOString(),
  };

  expect((await busyFor(owner.id, linkId)).warpdrive).toEqual([otherMeeting]);
  expect(await busyFor(owner.id, other.value.id)).toEqual({
    warpdrive: [meeting],
    google: [meeting],
  });
});

it("does not free a Google time because the link once had a cancelled booking then", async () => {
  const { owner, linkId } = await bookedLink("cancelled");

  expect((await busyFor(owner.id, linkId)).google).toEqual([meeting]);
});
