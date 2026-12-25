import { setTimeout as sleep } from "node:timers/promises";
import { inspect } from "node:util";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { bookingRequest, rowsOfHost } from "@/features/scheduling/bookingFixtures.test-helpers";
import {
  answered,
  context,
  freshRequestState,
  holdingNotifications,
  never,
  notifiedEvents,
  onReminderSend,
  openLink,
  postFrom,
  publicWorld,
} from "@/features/scheduling/publicRoutes.test-helpers";
import { seam } from "@/features/scheduling/publicSeam.test-helpers";
import { POST } from "./route";

vi.mock("@/db/client", async () =>
  (await import("@/features/scheduling/publicSeam.test-helpers")).dbModule(),
);
vi.mock("@/features/scheduling/google/access", async () =>
  (await import("@/features/scheduling/publicSeam.test-helpers")).accessModule(),
);

const ANSWER_WITHIN_MS = 15_000;
const POLL_MS = 50;
const POLLS = 200;

let world: Awaited<ReturnType<typeof publicWorld>>;
beforeAll(async () => {
  world = await publicWorld();
});
afterAll(async () => {
  await world.close();
});
beforeEach(() => {
  seam.db = world.db;
  freshRequestState();
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function book() {
  const { token, host } = await openLink(world.db, world.meetingTypeId);
  const started = performance.now();
  const res = await answered(await POST(postFrom("10.0.0.1", bookingRequest()), context(token)));
  return { res, host, took: performance.now() - started };
}

const quietLog = () => vi.spyOn(console, "error").mockImplementation(() => undefined);

describe("a saved booking with a stuck follow-up", () => {
  test("answers success when the reminder never settles", async () => {
    onReminderSend(never);
    const log = quietLog();
    const { res, host, took } = await book();
    expect(res.status).toBe(200);
    expect(took).toBeLessThan(ANSWER_WITHIN_MS);
    expect(inspect(log.mock.calls)).toContain("reminder");
    expect(await notifiedEvents(world.db, host.id)).toEqual(["booked"]);
  });

  test("answers success when the notification never settles", async () => {
    const log = quietLog();
    const { res, host, took } = await holdingNotifications(world.pool, book);
    expect(res.status).toBe(200);
    expect(took).toBeLessThan(ANSWER_WITHIN_MS);
    expect(inspect(log.mock.calls)).toContain("notify");
    expect(await rowsOfHost(world.db, host.id)).toEqual({ activities: 1, bookings: 1 });
  });

  test("tells the owner while the reminder is still pending", async () => {
    onReminderSend(async () => {
      for (let poll = 0; poll < POLLS; poll++) {
        const rows = await world.db.query.notifications.findMany();
        if (rows.length > 0) return "queued";
        await sleep(POLL_MS);
      }
      return never();
    });
    await world.db.execute("DELETE FROM notifications");
    const log = quietLog();
    const { res } = await book();
    expect(res.status).toBe(200);
    expect(log.mock.calls).toEqual([]);
  });

  test("reads nothing more from the database once the booking is saved", async () => {
    onReminderSend(() => {
      seam.db = new Proxy(
        {},
        {
          get: () => {
            throw new TypeError("database read after commit");
          },
        },
      );
      return Promise.resolve("queued");
    });
    const { res } = await book();
    expect(res.status).toBe(200);
    expect(res.body.booking).toMatchObject({ hostName: "Test User", canReschedule: true });
  });
});
