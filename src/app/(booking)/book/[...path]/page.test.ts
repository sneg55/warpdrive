import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { BOOKING_PAGE_PREFIX, SCHEDULING_LIMITS, SHARE_CODE_CHARS } from "@/constants/scheduling";
import { schedulingLinks, users } from "@/db/schema";
import { at, NOW } from "@/features/scheduling/bookingFixtures.test-helpers";
import { listLinks } from "@/features/scheduling/linkList";
import {
  context,
  freshRequestState,
  getFrom,
  openLink,
  publicWorld,
} from "@/features/scheduling/publicRoutes.test-helpers";
import { publicLinkView } from "@/features/scheduling/publicView";
import { newToken } from "@/features/scheduling/token";
import { BookingPage } from "@/features/scheduling/ui/public/BookingPage";
import { Unavailable } from "@/features/scheduling/ui/public/Unavailable";
import { GET as getSlots } from "../../../api/booking/[token]/slots/route";
import BookRoute, { generateMetadata } from "./page";

const request = vi.hoisted(() => ({ ip: "10.0.0.1" }));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers({ "x-forwarded-for": request.ip })),
}));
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
let calendar: ReturnType<typeof freshRequestState>;
beforeEach(() => {
  calendar = freshRequestState();
});

const open = (patch?: Parameters<typeof openLink>[2]) =>
  openLink(world.db, world.meetingTypeId, patch);
const UNAVAILABLE = { type: Unavailable, props: { reason: "unavailable" } };
const atPath = (...path: string[]) => ({ params: Promise.resolve({ path }) });
const load = async (...path: string[]) => {
  const { type, props } = await BookRoute(atPath(...path));
  return { type, props };
};
const titleOf = (token: string) => generateMetadata(atPath(token));

describe("/book/<name>/<meeting>-<code>", () => {
  test("hands the client the public view, the token and the bookable window, nothing else", async () => {
    const { host, link, token } = await open({ minimumNoticeMinutes: 60, daysAhead: 2 });
    const page = await load(token);
    expect(page.type).toBe(BookingPage);
    const found = { link, host, share: {} } as unknown as Parameters<typeof publicLinkView>[0];
    expect(page.props).toEqual({
      token,
      view: publicLinkView(found),
      window: {
        start: new Date(NOW.getTime() + 3_600_000).toISOString(),
        end: new Date(NOW.getTime() + 2 * 86_400_000 + 1).toISOString(),
      },
    });
    expect(await titleOf(token)).toEqual({ title: { absolute: `Intro call with ${host.name}` } });
  });

  test("opens the address a link is copied with, and its times load with the code alone", async () => {
    const { host, link } = await open();
    const signal = new AbortController().signal;
    const [listed] = await listLinks(world.db, host.id, signal);
    const path = new URL(listed?.url ?? "").pathname.slice(BOOKING_PAGE_PREFIX.length).split("/");

    const page = await load(...path);

    expect(path).toHaveLength(2);
    expect(page.type).toBe(BookingPage);
    expect(page.props).toMatchObject({ view: { meetingName: link.meetingName } });
    const { token } = page.props as { token: string };
    expect(token).toHaveLength(SHARE_CODE_CHARS);
    const range = new URLSearchParams({ from: at("00:00"), to: at("23:00") }).toString();
    const times = await getSlots(getFrom("10.0.0.9", range), context(token));
    expect(times.status).toBe(200);
  });

  test("opens a specific-times link on its first time, months away", async () => {
    const { token } = await open({
      kind: "specific",
      weeklyHours: null,
      offeredStarts: ["2030-05-02T10:00:00.000Z", "2030-06-02T10:00:00.000Z"],
    });
    expect((await load(token)).props).toMatchObject({
      window: { start: "2030-05-02T10:00:00.000Z", end: "2030-06-02T10:00:00.001Z" },
    });
  });

  test("still opens a link with nothing left to offer, on the current month", async () => {
    const { token } = await open({
      kind: "specific",
      weeklyHours: null,
      offeredStarts: [at("10:00", "02")],
    });
    expect((await load(token)).props).toMatchObject({
      window: { start: NOW.toISOString(), end: new Date(NOW.getTime() + 1).toISOString() },
    });
  });

  test("shows one state for unknown, malformed, deleted and deactivated", async () => {
    const deleted = await open();
    await world.db
      .update(schedulingLinks)
      .set({ deletedAt: new Date() })
      .where(eq(schedulingLinks.id, deleted.link.id));
    const gone = await open();
    await world.db.update(users).set({ isActive: false }).where(eq(users.id, gone.host.id));
    for (const token of [newToken(), "x", "%00", deleted.token, gone.token]) {
      expect([token, await load(token)]).toEqual([token, UNAVAILABLE]);
      expect(await titleOf(token)).toEqual({ title: { absolute: "Book a meeting" } });
    }
  });

  test("shows the same state when loading throws, and logs no invitee or link text", async () => {
    const { token } = await open({ weeklyHours: { 1: "secret" } as never });
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const page = await load(token);
    const output = JSON.stringify(logged.mock.calls);
    logged.mockRestore();
    expect(page).toEqual(UNAVAILABLE);
    expect(output).toContain("public booking page failed");
    expect(output).not.toContain(token);
  });

  test("counts against the same limit as the slots route, for each visitor alone", async () => {
    const { token } = await open();
    request.ip = "10.0.0.7";
    for (let i = 0; i < SCHEDULING_LIMITS.slotRequestsPerMinutePerIp; i += 1) {
      await getSlots(getFrom(request.ip, "from=bad"), context(token));
    }
    expect(await load(token)).toEqual({ type: Unavailable, props: { reason: "limited" } });
    expect(await titleOf(token)).toEqual({ title: { absolute: "Book a meeting" } });
    request.ip = "10.0.0.8";
    expect((await load(token)).type).toBe(BookingPage);
    expect(calendar.calls).toEqual([]);
  });
});
