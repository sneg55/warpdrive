import { inspect } from "node:util";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import * as observability from "@/features/observability/server";
import { at } from "@/features/scheduling/bookingFixtures.test-helpers";
import {
  answered,
  bookedLink,
  context,
  freshRequestState,
  never,
  notifiedEvents,
  onReminderSend,
  postFrom,
  publicWorld,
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
afterEach(() => {
  vi.restoreAllMocks();
});

async function move() {
  const { manageToken, host } = await bookedLink(world.db, world.meetingTypeId);
  const request = postFrom("10.0.0.1", { start: at("14:00") });
  const res = await answered(await POST(request, context(manageToken)));
  return { res, host };
}

describe("a saved reschedule with a failing reminder", () => {
  test("logs the class of the failure and nothing raw, and still tells the owner", async () => {
    const secret = "jane@example.com";
    onReminderSend(() => Promise.reject(new TypeError(`no reminder for ${secret}`)));
    const captured = vi.spyOn(observability, "captureServerError");
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { res, host } = await move();
    expect(res.status).toBe(200);
    expect(inspect(log.mock.calls, { depth: 10 })).not.toContain(secret);
    expect(log.mock.calls).toEqual([
      ["public booking follow-up failed", { effect: "reminder", cause: "TypeError" }],
    ]);
    expect(captured).not.toHaveBeenCalled();
    expect(await notifiedEvents(world.db, host.id)).toEqual(["rescheduled"]);
  });

  test("answers success when the reminder never settles", async () => {
    onReminderSend(never);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { res, host } = await move();
    expect(res.status).toBe(200);
    expect(res.body.booking).toMatchObject({ startsAt: at("14:00") });
    expect(await notifiedEvents(world.db, host.id)).toEqual(["rescheduled"]);
  });
});
