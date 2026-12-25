import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { at, rowsOfHost } from "@/features/scheduling/bookingFixtures.test-helpers";
import { rows } from "@/features/scheduling/manageFixtures.test-helpers";
import {
  answered,
  bookedLink,
  context,
  freshRequestState,
  notifiedEvents,
  postFrom,
  publicWorld,
  refusal,
} from "@/features/scheduling/publicRoutes.test-helpers";
import { newToken } from "@/features/scheduling/token";
import { GET, POST } from "./route";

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

const booked = () => bookedLink(world.db, world.meetingTypeId);
const send = async (token: string, body: unknown = {}, type?: string) =>
  answered(await POST(postFrom("10.0.0.1", body, type), context(token)));

describe("POST /api/booking/manage/<token>/cancel", () => {
  test("cancels, ignoring the body, and tells the owner once", async () => {
    const { manageToken, booking, host } = await booked();
    const first = await send(manageToken, "{not json", "text/plain");
    expect([first.status, first.body]).toEqual([200, { ok: true }]);
    const again = await send(manageToken);
    expect([again.status, again.body]).toEqual([200, { ok: true }]);
    expect((await rows(world.db, booking.id)).booking.status).toBe("cancelled");
    expect(await notifiedEvents(world.db, host.id)).toEqual(["cancelled"]);
  });

  test("finishes even when the client has gone away", async () => {
    const { manageToken, booking } = await booked();
    const gone = new Request(postFrom("10.0.0.1", {}), { signal: AbortSignal.abort() });
    const res = await answered(await POST(gone, context(manageToken)));
    expect([res.status, res.body]).toEqual([200, { ok: true }]);
    expect((await rows(world.db, booking.id)).booking.status).toBe("cancelled");
  });

  test("refuses a started meeting and an unknown booking", async () => {
    const { manageToken } = await booked();
    vi.setSystemTime(new Date(at("10:05")));
    const started = await send(manageToken);
    expect([started.status, started.body]).toEqual([409, refusal(ERROR_IDS.SCHED_BOOKING_STARTED)]);
    const unknown = await send(newToken());
    expect([unknown.status, unknown.body]).toEqual([404, refusal(ERROR_IDS.SCHED_UNAVAILABLE)]);
  });

  test("answers GET with 405 and changes nothing", async () => {
    const { manageToken, booking, host } = await booked();
    const request = new Request("http://localhost/api/booking", {
      headers: { "x-forwarded-for": "10.0.0.1" },
    });
    const serve: (request: Request, route: ReturnType<typeof context>) => Response = GET;
    const response = serve(request, context(manageToken));
    expect(response.headers.get("allow")).toBe("POST");
    const res = await answered(response);
    expect(res.status).toBe(405);
    expect((await rows(world.db, booking.id)).booking.status).toBe("booked");
    expect(await rowsOfHost(world.db, host.id)).toEqual({ activities: 1, bookings: 1 });
    expect(await notifiedEvents(world.db, host.id)).toEqual([]);
  });
});
