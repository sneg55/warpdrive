import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { API_MAX_BODY_BYTES } from "@/constants/apiLimits";
import { ERROR_IDS } from "@/constants/errorIds";
import { RATE_LIMITS } from "@/constants/rateLimits";
import { users } from "@/db/schema";
import { at, bookingRequest, rowsOfHost } from "@/features/scheduling/bookingFixtures.test-helpers";
import type { createFakeCalendar } from "@/features/scheduling/calendarFake.test-helpers";
import { calendarUnavailable } from "@/features/scheduling/google/failures";
import {
  answered,
  context,
  freshRequestState,
  openLink,
  postFrom,
  publicWorld,
  refusal,
} from "@/features/scheduling/publicRoutes.test-helpers";
import { newToken } from "@/features/scheduling/token";
import { POST } from "./route";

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
const send = async (token: string, body: unknown, ip = "10.0.0.1", type?: string) =>
  answered(await POST(postFrom(ip, body, type), context(token)));

describe("POST /api/booking/<token>", () => {
  test("books and answers exactly the public booking view", async () => {
    const { token } = await openLink(world.db, world.meetingTypeId, {
      videoMode: "fixed_url",
      videoUrl: "https://video.example.com/secret-room",
    });
    const res = await send(token, bookingRequest());
    expect(res.status).toBe(200);
    expect(Object.keys(res.body)).toEqual(["ok", "booking"]);
    expect(res.body.booking).toEqual({
      meetingName: "Intro call",
      hostName: "Test User",
      hostIsTold: true,
      startsAt: at("10:00"),
      endsAt: at("10:30"),
      inviteeEmail: "jane@example.com",
      managePath: expect.stringMatching(/^\/booking\/[A-Za-z0-9_-]{43}$/),
      canReschedule: true,
      canCancel: true,
      cancelled: false,
    });
    expect(res.text).not.toContain("secret-room");
  });

  test("refuses a taken time and a fourth upcoming booking", async () => {
    const { token } = await open();
    await send(token, bookingRequest());
    const taken = await send(token, bookingRequest({ email: "other@example.com" }));
    expect([taken.status, taken.body]).toEqual([409, refusal(ERROR_IDS.SCHED_SLOT_TAKEN)]);
    await send(token, bookingRequest({ start: at("11:00") }));
    await send(token, bookingRequest({ start: at("12:00") }));
    const fourth = await send(token, bookingRequest({ start: at("13:00") }));
    expect([fourth.status, fourth.body]).toEqual([429, refusal(ERROR_IDS.SCHED_TOO_MANY_BOOKINGS)]);
  });

  test("gives one answer for unknown, deactivated, calendar-failed and malformed", async () => {
    const gone = await open();
    await world.db.update(users).set({ isActive: false }).where(eq(users.id, gone.host.id));
    const failing = await open();
    calendar.failNext("freeBusy", calendarUnavailable());
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const answers = [
      await send(failing.token, bookingRequest()),
      await send(newToken(), bookingRequest()),
      await send(gone.token, bookingRequest()),
      await send("a".repeat(10_000), bookingRequest()),
    ];
    vi.restoreAllMocks();
    for (const res of answers) {
      expect(res.status).toBe(404);
      expect(res.text).toBe(JSON.stringify(refusal(ERROR_IDS.SCHED_UNAVAILABLE)));
    }
  });

  test("answers hostile input with a 4xx and only an id", async () => {
    const { token, host } = await open();
    const cases: [unknown, number, string, string?][] = [
      [bookingRequest({ timeZone: "Foo/Bar" }), 400, ERROR_IDS.SCHED_INPUT_INVALID],
      [bookingRequest({ name: "Jane\u0000Doe" }), 400, ERROR_IDS.API_BODY_NUL_CHARACTER],
      [bookingRequest({ name: "see https://spam.test" }), 400, ERROR_IDS.SCHED_INPUT_INVALID],
      ["a".repeat(API_MAX_BODY_BYTES + 1), 413, ERROR_IDS.API_BODY_TOO_LARGE],
      ["{not json", 400, ERROR_IDS.API_BODY_MALFORMED],
      ["null", 400, ERROR_IDS.SCHED_INPUT_INVALID],
      [bookingRequest(), 415, ERROR_IDS.API_MEDIA_TYPE, "text/plain"],
    ];
    for (const [body, status, id, type] of cases) {
      const res = await send(token, body, `10.0.2.${status % 250}`, type);
      expect([res.status, res.body]).toEqual([status, refusal(id)]);
    }
    expect(await rowsOfHost(world.db, host.id)).toEqual({ activities: 0, bookings: 0 });
  });

  test("limits bookings to 10 an hour per address and 30 per link", async () => {
    expect([RATE_LIMITS.bookingWriteIp.limit, RATE_LIMITS.bookingWriteLink.limit]).toEqual([
      10, 30,
    ]);
    const token = newToken();
    for (let i = 0; i < 10; i++) expect((await send(token, "null")).status).toBe(400);
    const blocked = await POST(postFrom("10.0.0.1", "null"), context(token));
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
    for (let i = 0; i < 20; i++) {
      expect((await send(token, "null", `10.3.0.${i}`)).status).toBe(400);
    }
    expect((await send(token, "null", "10.4.0.1")).status).toBe(429);
  });
});
