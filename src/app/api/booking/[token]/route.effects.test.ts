import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { PGBOSS_QUEUE_ACTIVITY_REMINDER } from "@/constants/jobNames";
import { activities, schedulingBookings } from "@/db/schema";
import { at, bookingRequest } from "@/features/scheduling/bookingFixtures.test-helpers";
import {
  answered,
  context,
  freshRequestState,
  notifiedEvents,
  openLink,
  postFrom,
  publicWorld,
  queuedReminders,
  refusal,
} from "@/features/scheduling/publicRoutes.test-helpers";
import { POST } from "./route";

vi.mock("@/db/client", async () =>
  (await import("@/features/scheduling/publicSeam.test-helpers")).dbModule(),
);
vi.mock("@/features/scheduling/google/access", async () =>
  (await import("@/features/scheduling/publicSeam.test-helpers")).accessModule(),
);

let world: Awaited<ReturnType<typeof publicWorld>>;
beforeAll(async () => {
  world = await publicWorld();
});
afterAll(async () => {
  await world.close();
});
beforeEach(() => {
  freshRequestState();
});

const open = () => openLink(world.db, world.meetingTypeId);
const send = async (token: string, body: unknown) =>
  answered(await POST(postFrom("10.0.0.1", body), context(token)));
const activityOf = async (hostId: string) => {
  const rows = await world.db.select().from(activities);
  return rows.find((row) => row.ownerId === hostId)?.id ?? "";
};

describe("what a booking sets off", () => {
  test("queues the reminder and tells the owner once, not again on a repeat", async () => {
    const { token, host } = await open();
    const body = bookingRequest();
    const first = await send(token, body);
    const again = await send(token, body);
    expect(again.body).toEqual(first.body);
    const activityId = await activityOf(host.id);
    expect(await queuedReminders(world.db, activityId)).toHaveLength(1);
    expect(await notifiedEvents(world.db, host.id)).toEqual(["booked"]);
  });

  test("stays booked and still tells the owner when the reminder cannot be queued", async () => {
    const { token, host } = await open();
    await world.db.execute(
      sql.raw(
        `ALTER TABLE pgboss.job ADD CONSTRAINT no_reminders CHECK (name <> '${PGBOSS_QUEUE_ACTIVITY_REMINDER}') NOT VALID`,
      ),
    );
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await send(token, bookingRequest());
    const logged = JSON.stringify(log.mock.calls);
    log.mockRestore();
    await world.db.execute(sql`ALTER TABLE pgboss.job DROP CONSTRAINT no_reminders`);
    expect(res.status).toBe(200);
    expect(await notifiedEvents(world.db, host.id)).toEqual(["booked"]);
    expect(logged).toContain("23514");
    expect(logged).not.toContain("jane@example.com");
  });

  test("logs a database failure by code alone, never its message", async () => {
    const { token, host } = await open();
    await world.db.execute(
      sql`ALTER TABLE scheduling_bookings ADD CONSTRAINT no_inserts CHECK (false) NOT VALID`,
    );
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await send(token, bookingRequest({ start: at("11:00"), name: "Private Person" }));
    const logged = JSON.stringify(log.mock.calls);
    log.mockRestore();
    await world.db.execute(sql`ALTER TABLE scheduling_bookings DROP CONSTRAINT no_inserts`);
    expect([res.status, res.body]).toEqual([500, refusal(ERROR_IDS.SCHED_UNAVAILABLE)]);
    expect(logged).toContain("23514");
    expect(logged).not.toContain("Private Person");
    expect(logged).not.toContain("jane@example.com");
    expect(await notifiedEvents(world.db, host.id)).toEqual([]);
    const booked = await world.db.select().from(schedulingBookings);
    expect(booked.filter((row) => row.hostId === host.id)).toEqual([]);
  });
});
