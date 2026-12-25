import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { activities, schedulingBookings, schedulingLinks } from "@/db/schema";
import { at } from "@/features/scheduling/bookingFixtures.test-helpers";
import {
  bookedLink,
  context,
  freshRequestState,
  notifiedEvents,
  publicWorld,
} from "@/features/scheduling/publicRoutes.test-helpers";
import { newToken } from "@/features/scheduling/token";
import { ManagePage } from "@/features/scheduling/ui/public/ManagePage";
import { Unavailable } from "@/features/scheduling/ui/public/Unavailable";
import ManageRoute, { generateMetadata } from "./page";

vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers({ "x-forwarded-for": "10.0.0.1" })),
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

const load = async (token: string) => {
  const { type, props } = await ManageRoute(context(token));
  return { type, props: props as Record<string, unknown> };
};

describe("/booking/<manage token>", () => {
  test("hands the client the booking view, the token and the window, and changes nothing", async () => {
    const { host, booking, activity, manageToken } = await bookedLink(
      world.db,
      world.meetingTypeId,
    );
    const callsBefore = calendar.calls.length;
    const page = await load(manageToken);
    expect(page.type).toBe(ManagePage);
    expect(Object.keys(page.props).sort()).toEqual(["token", "view", "window"]);
    expect(page.props).toMatchObject({
      token: manageToken,
      view: {
        meetingName: "Intro call",
        hostName: host.name,
        startsAt: at("10:00"),
        inviteeEmail: "jane@example.com",
        canReschedule: true,
        canCancel: true,
      },
    });
    expect(await generateMetadata(context(manageToken))).toEqual({
      title: { absolute: `Intro call with ${host.name}` },
    });
    const [after] = await world.db
      .select()
      .from(schedulingBookings)
      .where(eq(schedulingBookings.id, booking.id));
    expect(after).toEqual(booking);
    const [meeting] = await world.db
      .select()
      .from(activities)
      .where(eq(activities.id, activity.id));
    expect(meeting).toEqual(activity);
    expect(await notifiedEvents(world.db, host.id)).toEqual([]);
    expect(calendar.calls).toHaveLength(callsBefore);
  });

  test("still opens a booking whose link was deleted, with only Cancel left", async () => {
    const { link, manageToken } = await bookedLink(world.db, world.meetingTypeId);
    await world.db
      .update(schedulingLinks)
      .set({ deletedAt: new Date() })
      .where(eq(schedulingLinks.id, link.id));
    expect((await load(manageToken)).props).toMatchObject({
      view: { canReschedule: false, canCancel: true },
    });
  });

  test("shows the unavailable state for a token nobody has, or a booking link's token", async () => {
    const { token } = await bookedLink(world.db, world.meetingTypeId);
    for (const unknown of [newToken(), "x", token]) {
      expect(await load(unknown)).toEqual({
        type: Unavailable,
        props: { reason: "unavailable" },
      });
      expect(await generateMetadata(context(unknown))).toEqual({
        title: { absolute: "Book a meeting" },
      });
    }
  });
});
