import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { schedulingLinks, users } from "@/db/schema";
import { at } from "@/features/scheduling/bookingFixtures.test-helpers";
import { signal } from "@/features/scheduling/linkFixtures.test-helpers";
import { cancelBooking } from "@/features/scheduling/manage";
import {
  answered,
  bookedLink,
  context,
  freshRequestState,
  getFrom,
  publicWorld,
  refusal,
} from "@/features/scheduling/publicRoutes.test-helpers";
import { newToken } from "@/features/scheduling/token";
import { GET } from "./route";

vi.mock("@/db/client", async () =>
  (await import("@/features/scheduling/publicSeam.test-helpers")).dbModule(),
);
vi.mock("@/features/scheduling/google/access", async () =>
  (await import("@/features/scheduling/publicSeam.test-helpers")).accessModule(),
);

let world: Awaited<ReturnType<typeof publicWorld>>;
let calendar: ReturnType<typeof freshRequestState>;
beforeAll(async () => {
  world = await publicWorld();
});
afterAll(async () => {
  await world.close();
});
beforeEach(() => {
  calendar = freshRequestState();
});

const booked = () => bookedLink(world.db, world.meetingTypeId);
const ask = async (token: string, query?: string) =>
  answered(await GET(getFrom("10.0.0.1", query), context(token)));

describe("GET /api/booking/manage/<token>/slots", () => {
  test("offers times with the meeting's own time counted as free", async () => {
    const { manageToken } = await booked();
    calendar.busy.push({ start: new Date(at("10:00")), end: new Date(at("10:30")) });
    const res = await ask(manageToken);
    expect(res.status).toBe(200);
    expect(Object.keys(res.body)).toEqual(["ok", "slots"]);
    expect(res.body.slots).toContain(at("10:00"));
    expect(res.body.slots).toContain(at("10:30"));
  });

  test("refuses a range over 42 days", async () => {
    const { manageToken } = await booked();
    const res = await ask(manageToken, "from=2030-01-08T00:00:00.000Z&to=2030-03-08T00:00:00.000Z");
    expect([res.status, res.body]).toEqual([400, refusal(ERROR_IDS.SCHED_INPUT_INVALID)]);
  });

  test("says a cancelled or started meeting cannot move", async () => {
    const cancelled = await booked();
    await cancelBooking(world.db, { now: () => new Date() }, cancelled.manageToken, signal);
    const first = await ask(cancelled.manageToken);
    expect([first.status, first.body]).toEqual([409, refusal(ERROR_IDS.SCHED_BOOKING_CANCELLED)]);
    const started = await booked();
    vi.setSystemTime(new Date(at("10:05")));
    const second = await ask(started.manageToken);
    expect([second.status, second.body]).toEqual([409, refusal(ERROR_IDS.SCHED_BOOKING_STARTED)]);
  });

  test("logs the id alone of an error it answers as unavailable", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await ask(newToken());
    const calls = [...log.mock.calls];
    log.mockRestore();
    expect(calls).toEqual([
      [
        "public booking request refused",
        { route: "manage/slots", id: ERROR_IDS.SCHED_BOOKING_NOT_FOUND },
      ],
    ]);
  });

  test("gives one answer for an unknown booking, a deleted link and a deactivated owner", async () => {
    const deleted = await booked();
    await world.db
      .update(schedulingLinks)
      .set({ deletedAt: new Date() })
      .where(eq(schedulingLinks.id, deleted.link.id));
    const gone = await booked();
    await world.db.update(users).set({ isActive: false }).where(eq(users.id, gone.host.id));
    for (const token of [newToken(), deleted.manageToken, gone.manageToken, "nope"]) {
      const res = await ask(token);
      expect(res.status).toBe(404);
      expect(res.text).toBe(JSON.stringify(refusal(ERROR_IDS.SCHED_UNAVAILABLE)));
    }
  });
});
