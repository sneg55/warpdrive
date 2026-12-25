import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { schedulingLinks, users } from "@/db/schema";
import { at } from "@/features/scheduling/bookingFixtures.test-helpers";
import type { createFakeCalendar } from "@/features/scheduling/calendarFake.test-helpers";
import { calendarUnavailable } from "@/features/scheduling/google/failures";
import {
  answered,
  bookedLink,
  context,
  freshRequestState,
  getFrom,
  openLink,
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
let calendar: ReturnType<typeof createFakeCalendar>;
beforeAll(async () => {
  world = await publicWorld();
});
afterAll(async () => {
  await world.close();
});
beforeEach(() => {
  calendar = freshRequestState();
});

const open = () => openLink(world.db, world.meetingTypeId);
const ask = async (token: string, query?: string, ip = "10.0.0.1") =>
  answered(await GET(getFrom(ip, query), context(token)));

describe("GET /api/booking/<token>/slots", () => {
  test("answers ok and UTC start times, nothing else", async () => {
    const { token } = await open();
    const res = await ask(token);
    expect(res.status).toBe(200);
    expect(Object.keys(res.body)).toEqual(["ok", "slots"]);
    expect(res.body.slots).toContain(at("10:00"));
    expect((res.body.slots as string[]).every((slot) => slot.endsWith("Z"))).toBe(true);
  });

  test("gives one answer for unknown, deleted, deactivated, calendar-failed and malformed", async () => {
    const deleted = await open();
    await world.db
      .update(schedulingLinks)
      .set({ deletedAt: new Date() })
      .where(eq(schedulingLinks.id, deleted.link.id));
    const gone = await open();
    await world.db.update(users).set({ isActive: false }).where(eq(users.id, gone.host.id));
    const failing = await open();
    calendar.failNext("freeBusy", calendarUnavailable());
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const answers = [
      await ask(failing.token),
      await ask(newToken()),
      await ask(deleted.token),
      await ask(gone.token),
      await ask("a".repeat(10_000)),
      await ask(`${newToken().slice(0, 42)}\u0000`),
    ];
    vi.restoreAllMocks();
    for (const res of answers) {
      expect(res.status).toBe(404);
      expect(res.text).toBe(JSON.stringify(refusal(ERROR_IDS.SCHED_UNAVAILABLE)));
    }
  });

  test("says a used one-time link is closed", async () => {
    const used = await bookedLink(world.db, world.meetingTypeId, {
      kind: "specific",
      weeklyHours: null,
      offeredStarts: [at("10:00")],
    });
    const res = await ask(used.token);
    expect(res.status).toBe(409);
    expect(res.body).toEqual(refusal(ERROR_IDS.SCHED_LINK_CLOSED));
  });

  test("accepts 42 days and refuses anything longer, empty, backwards or absurd", async () => {
    const { token } = await open();
    const from = "from=2030-01-08T00:00:00.000Z";
    expect((await ask(token, `${from}&to=2030-02-19T00:00:00.000Z`)).status).toBe(200);
    const bad = [
      `${from}&to=2030-02-19T00:00:00.001Z`,
      `${from}&to=2030-01-08T00:00:00.000Z`,
      `${from}&to=2030-01-07T00:00:00.000Z`,
      from,
      "from=tomorrow&to=later",
      "from=0000-01-01T00:00:00.000Z&to=0000-01-02T00:00:00.000Z",
      "from=9999-12-30T00:00:00.000Z&to=9999-12-31T00:00:00.000Z",
    ];
    for (const query of bad) {
      const res = await ask(token, query);
      expect([query, res.status]).toEqual([query, 400]);
      expect(res.body).toEqual(refusal(ERROR_IDS.SCHED_INPUT_INVALID));
    }
  });
});
