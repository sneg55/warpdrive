import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import * as bookRoute from "@/app/api/booking/[token]/route";
import * as linkSlots from "@/app/api/booking/[token]/slots/route";
import * as cancelRoute from "@/app/api/booking/manage/[token]/cancel/route";
import * as moveRoute from "@/app/api/booking/manage/[token]/reschedule/route";
import * as manageSlots from "@/app/api/booking/manage/[token]/slots/route";
import { deals, persons, users } from "@/db/schema";
import { seedUser } from "@/db/testing/factories";
import { at, bookingRequest, NOW, rowsOfHost } from "./bookingFixtures.test-helpers";
import { signal } from "./linkFixtures.test-helpers";
import { loadManagedBooking } from "./manage";
import { seedDeal } from "./manageFixtures.test-helpers";
import { loadPublicLink } from "./publicLink";
import {
  answered,
  context,
  freshRequestState,
  getFrom,
  openLink,
  postFrom,
  publicWorld,
  stringsOf,
} from "./publicRoutes.test-helpers";
import { publicBookingView, publicLinkView } from "./publicView";

vi.mock("@/db/client", async () => (await import("./publicSeam.test-helpers")).dbModule());
vi.mock("./google/access", async () => (await import("./publicSeam.test-helpers")).accessModule());

let world: Awaited<ReturnType<typeof publicWorld>>;
beforeAll(async () => {
  world = await publicWorld();
  freshRequestState();
});
afterAll(async () => {
  await world.close();
});

async function openWithSecrets() {
  const dealId = await seedDeal(world.db);
  await world.db.update(deals).set({ title: "Zebra acquisition" }).where(eq(deals.id, dealId));
  const [person] = await world.db
    .insert(persons)
    .values({
      name: "Crm Secretname",
      visibilityLevel: "all",
      ownerId: (await seedUser(world.db)).id,
    })
    .returning();
  const personId = person?.id ?? "";
  const opened = await openLink(
    world.db,
    world.meetingTypeId,
    {
      videoMode: "fixed_url",
      videoUrl: "https://video.example.com/hidden-room",
      inviteeFields: [{ id: "size", label: "Company size", required: false }],
    },
    { dealId, personId },
  );
  const [host] = await world.db.select().from(users).where(eq(users.id, opened.host.id));
  return { ...opened, dealId, personId, email: host?.email ?? "" };
}

async function managed(manageToken: string) {
  const found = await loadManagedBooking(world.db, manageToken, signal);
  if (!found.ok) throw found.error;
  return found.value;
}

describe("publicLinkView", () => {
  test("names exactly the public fields and never the video URL", async () => {
    const { token } = await openWithSecrets();
    const found = await loadPublicLink(world.db, token, signal);
    if (!found.ok) throw found.error;
    const view = publicLinkView(found.value);
    expect(view).toEqual({
      hostName: "Test User",
      meetingName: "Intro call",
      durationMinutes: 30,
      description: null,
      location: null,
      companyName: null,
      footer: null,
      requiresEmailCode: false,
      videoMode: "fixed_url",
      inviteeFields: [{ id: "size", label: "Company size", required: false }],
    });
    expect(Object.keys(view)).toHaveLength(10);
    expect(view.requiresEmailCode).toBe(false);
    expect(JSON.stringify(view)).not.toContain("hidden-room");
  });
});

describe("publicBookingView", () => {
  test("lets a future meeting move and cancel, and takes each away as it should", async () => {
    const { token } = await openWithSecrets();
    const res = await answered(
      await bookRoute.POST(postFrom("10.0.0.1", bookingRequest()), context(token)),
    );
    const manageToken = (res.body.booking as { managePath: string }).managePath.slice(-43);
    const source = await managed(manageToken);
    const flags = (patch: object, now = NOW) => {
      const view = publicBookingView({ ...source, ...patch }, now);
      return [view.canReschedule, view.canCancel, view.cancelled];
    };
    const started = new Date(at("10:00"));
    const cancelled = { booking: { ...source.booking, status: "cancelled" } };
    expect(flags({})).toEqual([true, true, false]);
    expect(flags({ host: null })).toEqual([false, true, false]);
    expect(publicBookingView(source, NOW).hostIsTold).toBe(true);
    expect(publicBookingView({ ...source, host: null }, NOW)).toMatchObject({
      hostName: "Test User",
      hostIsTold: false,
    });
    expect(flags({ link: { ...source.link, deletedAt: NOW } })).toEqual([false, true, false]);
    expect(flags({ schedulerOn: false })).toEqual([false, true, false]);
    expect(flags(cancelled)).toEqual([false, false, true]);
    expect(flags(cancelled, started)).toEqual([false, false, true]);
    expect(flags({ activity: { ...source.activity, deletedAt: NOW } })).toEqual([
      false,
      false,
      true,
    ]);
    expect(flags({}, started)).toEqual([false, false, false]);
  });
});

describe("public responses", () => {
  test("carry no CRM text, database id or owner address", async () => {
    freshRequestState();
    const secrets = await openWithSecrets();
    const ip = "10.0.5.1";
    const replies = [
      await answered(await linkSlots.GET(getFrom(ip), context(secrets.token))),
      await answered(await bookRoute.POST(postFrom(ip, bookingRequest()), context(secrets.token))),
    ];
    const token = (replies[1]?.body.booking as { managePath: string }).managePath.slice(-43);
    const source = await managed(token);
    replies.push(
      await answered(await manageSlots.GET(getFrom(ip), context(token))),
      await answered(await moveRoute.POST(postFrom(ip, { start: at("15:00") }), context(token))),
      await answered(await cancelRoute.POST(postFrom(ip, {}), context(token))),
      await answered(await moveRoute.POST(postFrom(ip, { start: at("16:00") }), context(token))),
    );
    expect(await rowsOfHost(world.db, secrets.host.id)).toEqual({ activities: 1, bookings: 1 });
    const found = await loadPublicLink(world.db, secrets.token, signal);
    if (!found.ok) throw found.error;
    const said = [...replies.map((r) => r.body), publicLinkView(found.value)].flatMap(stringsOf);
    const forbidden = [
      source.activity.subject,
      "Zebra acquisition",
      "Crm Secretname",
      secrets.email,
      `${secrets.host.id}@example.com`,
      secrets.host.id,
      secrets.link.id,
      secrets.dealId,
      secrets.personId,
      source.booking.id,
      source.booking.shareId,
      source.activity.id,
      source.activity.typeId,
    ];
    expect(forbidden.every((value) => value.length > 0)).toBe(true);
    for (const value of forbidden) {
      expect(said.filter((text) => text.includes(value))).toEqual([]);
    }
  });
});
