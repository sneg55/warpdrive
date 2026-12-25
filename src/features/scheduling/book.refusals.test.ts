import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { activities, users } from "@/db/schema";
import { makeTestDb, type TestDb } from "@/test/db";
import { book } from "./book";
import {
  at,
  bookingRequest,
  fakeDeps,
  rowsOfHost,
  seedHost,
  seedLink,
  startBoss,
} from "./bookingFixtures.test-helpers";
import { insertBooking, signal, typeId } from "./linkFixtures.test-helpers";
import type { SchedulingDeps } from "./offered";

let h: TestDb;
let queue: Awaited<ReturnType<typeof startBoss>>;
let meeting: string;

beforeAll(async () => {
  h = await makeTestDb();
  queue = await startBoss(h.url);
  meeting = await typeId(h.db);
}, 60_000);
afterAll(async () => {
  await queue.stop();
  await h.close();
});

const none = { activities: 0, bookings: 0 };

async function setup(
  patch: Partial<Parameters<typeof seedLink>[1]> = {},
  flags?: Record<string, boolean>,
) {
  const host = await seedHost(h.db, flags);
  const made = await seedLink(h.db, { ownerId: host.id, activityTypeId: meeting, ...patch });
  return { host, ...made, ...fakeDeps() };
}

async function refusal(deps: SchedulingDeps, token: string, patch = {}) {
  const r = await book(h.db, deps, token, bookingRequest(patch), signal);
  return r.ok ? "booked" : r.error.id;
}

async function occupy(hostId: string, time: string, durationMinutes: number) {
  await h.db.insert(activities).values({
    typeId: meeting,
    subject: "busy",
    ownerId: hostId,
    assigneeId: hostId,
    dueAt: new Date(at(time)),
    durationMinutes,
  });
}

describe("book refuses a slot that is not offered", () => {
  it.each([
    ["off the grid", { start: at("10:15") }],
    ["outside the hours", { start: at("08:00") }],
    ["in the past", { start: at("10:00", "06") }],
  ])("%s", async (_name, patch) => {
    const { host, token, deps } = await setup();
    expect(await refusal(deps, token, patch)).toBe(ERROR_IDS.SCHED_SLOT_TAKEN);
    expect(await rowsOfHost(h.db, host.id)).toEqual(none);
  });

  it("busy in warpdrive", async () => {
    const { host, token, deps } = await setup();
    await occupy(host.id, "09:45", 30);
    expect(await refusal(deps, token)).toBe(ERROR_IDS.SCHED_SLOT_TAKEN);
    expect(await rowsOfHost(h.db, host.id)).toEqual({ activities: 1, bookings: 0 });
  });

  it("busy inside the buffer before it", async () => {
    const { host, token, deps } = await setup({ bufferBeforeMinutes: 60 });
    await occupy(host.id, "09:00", 15);
    expect(await refusal(deps, token)).toBe(ERROR_IDS.SCHED_SLOT_TAKEN);
  });

  it("busy in Google", async () => {
    const { host, token, deps, calendar } = await setup();
    calendar.busy.push({ start: new Date(at("10:15")), end: new Date(at("10:45")) });
    expect(await refusal(deps, token)).toBe(ERROR_IDS.SCHED_SLOT_TAKEN);
    expect(await rowsOfHost(h.db, host.id)).toEqual(none);
  });

  it("inside the minimum notice since the page loaded", async () => {
    const { host, token, deps, clock } = await setup();
    clock.now = new Date(at("06:01"));
    expect(await refusal(deps, token)).toBe(ERROR_IDS.SCHED_SLOT_TAKEN);
    expect(await rowsOfHost(h.db, host.id)).toEqual(none);
  });
});

describe("book refuses what it cannot serve", () => {
  it("answers unavailable when Google fails, logs the real id and saves nothing", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { host, token, deps, calendar } = await setup();
    calendar.failNext("freeBusy", new AppError(ERROR_IDS.SCHED_CALENDAR_DENIED, "denied"));

    expect(await refusal(deps, token)).toBe(ERROR_IDS.SCHED_UNAVAILABLE);

    const output = JSON.stringify(logged.mock.calls);
    logged.mockRestore();
    expect(output).toContain(ERROR_IDS.SCHED_CALENDAR_DENIED);
    expect(output).not.toMatch(/Jane|jane@example\.com/);
    expect(await rowsOfHost(h.db, host.id)).toEqual(none);
  });

  it("answers unavailable for an unknown token", async () => {
    expect(await refusal(fakeDeps().deps, "nope")).toBe(ERROR_IDS.SCHED_UNAVAILABLE);
  });

  it("answers unavailable for a deleted link", async () => {
    const { host, token, deps } = await setup({ deletedAt: new Date() });
    expect(await refusal(deps, token)).toBe(ERROR_IDS.SCHED_UNAVAILABLE);
    expect(await rowsOfHost(h.db, host.id)).toEqual(none);
  });

  it("answers unavailable for a deactivated host", async () => {
    const { host, token, deps } = await setup();
    await h.db.update(users).set({ isActive: false }).where(eq(users.id, host.id));
    expect(await refusal(deps, token)).toBe(ERROR_IDS.SCHED_UNAVAILABLE);
    expect(await rowsOfHost(h.db, host.id)).toEqual(none);
  });

  it("answers unavailable for a host without activity.create", async () => {
    const { host, token, deps } = await setup({}, {});
    expect(await refusal(deps, token)).toBe(ERROR_IDS.SCHED_UNAVAILABLE);
    expect(await rowsOfHost(h.db, host.id)).toEqual(none);
  });

  it("closes a specific link once it has an active booking", async () => {
    const { host, token, deps } = await setup({
      kind: "specific",
      weeklyHours: null,
      offeredStarts: [at("10:00"), at("14:00")],
    });
    expect(await refusal(deps, token)).toBe("booked");
    expect(await refusal(deps, token, { start: at("14:00") })).toBe(ERROR_IDS.SCHED_LINK_CLOSED);
    expect(await rowsOfHost(h.db, host.id)).toEqual({ activities: 1, bookings: 1 });
  });

  it("holds one email to 3 upcoming bookings with a host", async () => {
    const { host, link, token, deps } = await setup();
    const seed = { linkId: link.id, hostId: host.id, typeId: meeting };
    await insertBooking(h.db, { ...seed, dueAt: new Date(at("10:00", "01")) });
    await insertBooking(h.db, { ...seed, dueAt: new Date(at("15:00")), status: "cancelled" });
    for (const time of ["10:00", "11:00", "12:00"]) {
      expect(await refusal(deps, token, { start: at(time) })).toBe("booked");
    }
    const fourth = { start: at("13:00"), email: "JANE@example.com" };

    expect(await refusal(deps, token, fourth)).toBe(ERROR_IDS.SCHED_TOO_MANY_BOOKINGS);
    expect(await rowsOfHost(h.db, host.id)).toEqual({ activities: 5, bookings: 5 });
    expect(await refusal(deps, token, { ...fourth, email: "other@example.com" })).toBe("booked");
  });

  it("still counts an upcoming meeting the invitee cancelled", async () => {
    const { host, link, token, deps } = await setup();
    const seed = { linkId: link.id, hostId: host.id, typeId: meeting };
    const cancelled = { status: "cancelled", cancelledBy: "invitee" } as const;
    for (const time of ["10:00", "11:00", "12:00"]) {
      await insertBooking(h.db, { ...seed, ...cancelled, dueAt: new Date(at(time)) });
    }

    expect(await refusal(deps, token, { start: at("13:00") })).toBe(
      ERROR_IDS.SCHED_TOO_MANY_BOOKINGS,
    );
  });

  it("does not count a cancelled meeting that has passed or that the host cancelled", async () => {
    const { host, link, token, deps } = await setup();
    const seed = { linkId: link.id, hostId: host.id, typeId: meeting };
    const byInvitee = { status: "cancelled", cancelledBy: "invitee" } as const;
    const byHost = { status: "cancelled", cancelledBy: "owner" } as const;
    for (const time of ["10:00", "11:00", "12:00"]) {
      await insertBooking(h.db, { ...seed, ...byInvitee, dueAt: new Date(at(time, "01")) });
      await insertBooking(h.db, { ...seed, ...byHost, dueAt: new Date(at(time)) });
    }

    expect(await refusal(deps, token, { start: at("13:00") })).toBe("booked");
  });

  it("counts the per-email limit for each host on its own", async () => {
    const full = await setup();
    const seed = { linkId: full.link.id, hostId: full.host.id, typeId: meeting };
    for (const time of ["10:00", "11:00", "12:00"]) {
      await insertBooking(h.db, { ...seed, dueAt: new Date(at(time)) });
    }
    const free = await setup();
    const next = { start: at("13:00") };

    expect(await refusal(full.deps, full.token, next)).toBe(ERROR_IDS.SCHED_TOO_MANY_BOOKINGS);
    expect(await refusal(free.deps, free.token, next)).toBe("booked");
  });
});
