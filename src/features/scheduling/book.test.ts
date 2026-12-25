import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { makeTestDb, type TestDb } from "@/test/db";
import { book } from "./book";
import {
  at,
  bookingRequest,
  fakeDeps,
  rowsOfHost,
  seedHost,
  seedLink,
  seedShare,
  startBoss,
} from "./bookingFixtures.test-helpers";
import { enqueueGoogleSync } from "./google/enqueue";
import { signal, typeId } from "./linkFixtures.test-helpers";

let h: TestDb;
let queue: Awaited<ReturnType<typeof startBoss>>;
let meeting: string;

beforeAll(async () => {
  h = await makeTestDb();
  queue = await startBoss(h.url);
  meeting = await typeId(h.db);
}, 60_000);
afterAll(async () => {
  await queue.stop();
  await h.close();
});

async function setup(patch: Partial<Parameters<typeof seedLink>[1]> = {}) {
  const host = await seedHost(h.db);
  const made = await seedLink(h.db, { ownerId: host.id, activityTypeId: meeting, ...patch });
  return { host, ...made, ...fakeDeps() };
}

async function booked(...args: Parameters<typeof book>) {
  const r = await book(...args);
  if (!r.ok) throw r.error;
  return r.value;
}

describe("book", () => {
  it("stores the activity, the booking snapshot and one queued job", async () => {
    const { host, link, share, token, deps } = await setup({
      description: "A first look",
      location: "Room 2",
      videoMode: "none",
    });
    const request = bookingRequest();

    const { booking, activity, created } = await booked(h.db, deps, token, request, signal);

    expect(created).toBe(true);
    expect(activity).toMatchObject({
      typeId: meeting,
      subject: "Intro call with Jane Doe",
      dueAt: new Date(at("10:00")),
      durationMinutes: 30,
      endAt: null,
      allDay: false,
      ownerId: host.id,
      assigneeId: host.id,
      location: "Room 2",
      videoCallUrl: null,
    });
    expect(activity.note).toBe("<p>Jane Doe<br>jane@example.com</p>");
    expect(booking).toMatchObject({
      linkId: link.id,
      shareId: share.id,
      hostId: host.id,
      activityId: activity.id,
      inviteeName: "Jane Doe",
      inviteeEmail: "jane@example.com",
      inviteeTimeZone: "Europe/Berlin",
      answers: [],
      meetingName: "Intro call",
      durationMinutes: 30,
      description: "A first look",
      videoMode: "none",
      videoUrl: null,
      status: "booked",
      googleStatus: "pending",
      idempotencyKey: request.idempotencyKey,
      googleEventId: booking.id.replaceAll("-", ""),
    });
    expect(Buffer.from(booking.manageToken, "base64url")).toHaveLength(32);
    const jobs = await queue.queued(booking.id);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      data: { bookingId: booking.id },
      singletonKey: booking.id,
      retryLimit: 8,
      retryBackoff: true,
    });
  });

  it.each([
    { videoMode: "google_meet" as const, videoUrl: null },
    { videoMode: "fixed_url" as const, videoUrl: "https://zoom.us/j/1" },
  ])("puts only a fixed video URL on the activity: $videoMode", async (video) => {
    const { token, deps } = await setup(video);
    const { booking, activity } = await booked(h.db, deps, token, bookingRequest(), signal);
    expect(activity.videoCallUrl).toBe(video.videoUrl);
    expect(booking).toMatchObject(video);
  });

  it("escapes every value in the note and keeps the labels asked at booking", async () => {
    const { token, deps } = await setup({
      inviteeFields: [
        { id: "a", label: "<b>Size</b>", required: true },
        { id: "b", label: "Skipped", required: false },
      ],
    });
    const request = bookingRequest({
      name: " <i>Jo</i> ",
      email: " O'Brien@Example.COM ",
      answers: [
        { fieldId: "b", value: "   " },
        { fieldId: "a", value: " <img src=x onerror=1>\r\ntwo\nthree " },
      ],
    });

    const { booking, activity } = await booked(h.db, deps, token, request, signal);

    expect(activity.note).toBe(
      "<p>&lt;i&gt;Jo&lt;/i&gt;<br>o&#39;brien@example.com</p>" +
        "<p>&lt;b&gt;Size&lt;/b&gt;: &lt;img src=x onerror=1&gt;<br>two<br>three</p>",
    );
    expect(booking.inviteeEmail).toBe("o'brien@example.com");
    expect(booking.answers).toEqual([
      { fieldId: "a", label: "<b>Size</b>", value: "<img src=x onerror=1>\r\ntwo\nthree" },
    ]);
  });

  it("returns the first booking for a repeated key, even once Google fails", async () => {
    const { host, token, deps, calendar } = await setup();
    const request = bookingRequest();
    const first = await booked(h.db, deps, token, request, signal);
    calendar.failNext("freeBusy", new AppError(ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE, "down"));

    const again = await booked(h.db, deps, token, request, signal);

    expect(again).toMatchObject({ created: false, booking: { id: first.booking.id } });
    expect(again.activity.id).toBe(first.activity.id);
    expect(await rowsOfHost(h.db, host.id)).toEqual({ activities: 1, bookings: 1 });
    expect(await queue.queued(first.booking.id)).toHaveLength(1);
  });

  it("refuses a key that belongs to another share", async () => {
    const { host, link, token, deps } = await setup();
    const request = bookingRequest();
    await booked(h.db, deps, token, request, signal);
    const other = await seedShare(h.db, link.id);

    const r = await book(h.db, deps, other.token, { ...request, start: at("11:00") }, signal);

    expect(r).toMatchObject({ ok: false, error: { id: ERROR_IDS.SCHED_INPUT_INVALID } });
    expect(await rowsOfHost(h.db, host.id)).toEqual({ activities: 1, bookings: 1 });
  });

  it("queues the job on the transaction, so a rollback takes it back", async () => {
    const bookingId = randomUUID();

    await expect(
      h.db.transaction(async (tx) => {
        await enqueueGoogleSync(tx, { bookingId, revision: 0 }, signal);
        tx.rollback();
      }),
    ).rejects.toThrow();

    expect(await queue.queued(bookingId)).toEqual([]);
  });

  it("leaves neither the activity nor the booking when the enqueue fails", async () => {
    const { host, token, deps } = await setup();
    await h.pool.query(`
      CREATE FUNCTION refuse_job() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE EXCEPTION 'queue refused'; END $$`);
    await h.pool.query(`
      CREATE TRIGGER refuse_job BEFORE INSERT ON pgboss.job
      FOR EACH ROW WHEN (NEW.name = 'scheduling.google') EXECUTE FUNCTION refuse_job()`);

    try {
      await expect(book(h.db, deps, token, bookingRequest(), signal)).rejects.toMatchObject({
        cause: { message: "queue refused" },
      });
      expect(await rowsOfHost(h.db, host.id)).toEqual({ activities: 0, bookings: 0 });
    } finally {
      await h.pool.query("DROP TRIGGER refuse_job ON pgboss.job");
      await h.pool.query("DROP FUNCTION refuse_job");
    }
  });
});
