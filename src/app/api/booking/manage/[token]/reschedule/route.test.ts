import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { REMINDER_LEAD_MINUTES } from "@/constants/jobNames";
import { scheduleReminder } from "@/features/activities/reminders";
import { at } from "@/features/scheduling/bookingFixtures.test-helpers";
import { signal } from "@/features/scheduling/linkFixtures.test-helpers";
import {
  answered,
  bookedLink,
  context,
  freshRequestState,
  notifiedEvents,
  postFrom,
  publicWorld,
  queuedReminders,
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
const send = async (token: string, body: unknown) =>
  answered(await POST(postFrom("10.0.0.1", body), context(token)));
const reminderAt = (time: string) =>
  new Date(Date.parse(at(time)) - REMINDER_LEAD_MINUTES * 60_000).toISOString();

describe("POST /api/booking/manage/<token>/reschedule", () => {
  test("moves the meeting and its reminder, and tells the owner", async () => {
    const { manageToken, activity, host } = await booked();
    await scheduleReminder(activity.id, activity.dueAt, signal);
    const res = await send(manageToken, { start: at("14:00") });
    expect(res.status).toBe(200);
    expect(Object.keys(res.body)).toEqual(["ok", "booking"]);
    expect(res.body.booking).toEqual({
      meetingName: "Intro call",
      hostName: "Test User",
      hostIsTold: true,
      startsAt: at("14:00"),
      endsAt: at("14:30"),
      inviteeEmail: "jane@example.com",
      managePath: `/booking/${manageToken}`,
      canReschedule: true,
      canCancel: true,
      cancelled: false,
    });
    expect(await queuedReminders(world.db, activity.id)).toEqual([reminderAt("14:00")]);
    expect(await notifiedEvents(world.db, host.id)).toEqual(["rescheduled"]);
  });

  test("does nothing further when the start is unchanged", async () => {
    const { manageToken, activity, host } = await booked();
    const res = await send(manageToken, { start: at("10:00") });
    expect(res.status).toBe(200);
    expect(await queuedReminders(world.db, activity.id)).toEqual([]);
    expect(await notifiedEvents(world.db, host.id)).toEqual([]);
  });

  test("refuses bad bodies, a time outside the hours and an unknown booking", async () => {
    const { manageToken } = await booked();
    for (const body of ["null", {}, { start: 5 }, { start: "soon" }]) {
      const res = await send(manageToken, body);
      expect([res.status, res.body]).toEqual([400, refusal(ERROR_IDS.SCHED_INPUT_INVALID)]);
    }
    const outside = await send(manageToken, { start: at("03:00") });
    expect([outside.status, outside.body]).toEqual([409, refusal(ERROR_IDS.SCHED_SLOT_TAKEN)]);
    const unknown = await send(newToken(), { start: at("14:00") });
    expect([unknown.status, unknown.body]).toEqual([404, refusal(ERROR_IDS.SCHED_UNAVAILABLE)]);
  });
});
