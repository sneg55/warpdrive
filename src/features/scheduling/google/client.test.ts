import { afterEach, describe, expect, it, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { createGoogleCalendarClient } from "./client";
import { body, event, range, reply } from "./clientTestStubs";

const BASE = "https://www.googleapis.com/calendar/v3";
const EVENTS = `${BASE}/calendars/primary/events`;
const signal = new AbortController().signal;
const client = createGoogleCalendarClient("secret-token");
const interval = {
  start: new Date("2027-01-04T10:00:00.000Z"),
  end: new Date("2027-01-04T11:00:00.000Z"),
};

function sent(fetchMock: ReturnType<typeof reply>) {
  const [url, init] = fetchMock.mock.calls[0] ?? [];
  const raw = init?.body;
  return {
    url,
    method: init?.method ?? "GET",
    headers: init?.headers,
    body: typeof raw === "string" ? (JSON.parse(raw) as Record<string, unknown>) : undefined,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("freeBusy", () => {
  it("queries primary with UTC instants and returns the busy intervals", async () => {
    const fetchMock = reply(200, {
      calendars: {
        primary: {
          busy: [{ start: "2027-01-04T11:00:00+01:00", end: "2027-01-04T12:00:00+01:00" }],
        },
      },
    });
    expect(await client.freeBusy(range, signal)).toEqual({ ok: true, value: [interval] });
    expect(sent(fetchMock)).toMatchObject({
      url: `${BASE}/freeBusy`,
      method: "POST",
      headers: { Authorization: "Bearer secret-token" },
      body: {
        timeMin: "2027-01-04T09:00:00.000Z",
        timeMax: "2027-01-04T17:00:00.000Z",
        items: [{ id: "primary" }],
      },
    });
  });

  it("reads an empty busy list without errors as free", async () => {
    reply(200, { calendars: { primary: { busy: [] } } });
    expect(await client.freeBusy(range, signal)).toEqual({ ok: true, value: [] });
  });

  it("fails on a per-calendar error instead of reporting the calendar as free", async () => {
    reply(200, {
      calendars: { primary: { busy: [], errors: [{ domain: "global", reason: "notFound" }] } },
    });
    expect(await client.freeBusy(range, signal)).toMatchObject({
      ok: false,
      error: { id: ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE, context: { reason: "notFound" } },
    });
  });

  it.each([
    ["no calendar at all", {}],
    ["only a calendar we did not ask about", { "other@example.com": { busy: [] } }],
    ["no busy list for primary", { primary: {} }],
  ])("fails when the answer has %s", async (_label, calendars) => {
    reply(200, { calendars });
    expect(await client.freeBusy(range, signal)).toMatchObject({
      ok: false,
      error: { id: ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE },
    });
  });
});

describe("event requests", () => {
  it("insert posts our id, the attendee, UTC times and a Meet request", async () => {
    const fetchMock = reply(200, event());
    await client.insert("ev1", body, signal);
    const request = sent(fetchMock);
    expect(request.url).toBe(`${EVENTS}?sendUpdates=all&conferenceDataVersion=1`);
    expect(request.method).toBe("POST");
    expect(request.body).toEqual({
      id: "ev1",
      summary: body.summary,
      description: body.description,
      location: "Room 1",
      start: { dateTime: "2027-01-04T10:00:00.000Z" },
      end: { dateTime: "2027-01-04T10:30:00.000Z" },
      attendees: [{ email: "jane@example.com", displayName: "Jane" }],
      conferenceData: {
        createRequest: {
          requestId: "booking-1",
          conferenceSolutionKey: { type: "hangoutsMeet" },
        },
      },
    });
  });

  it("patch leaves the guest list to Google even with a new Meet request", async () => {
    const fetchMock = reply(200, event());
    await client.patch("ev1", body, signal);
    expect(sent(fetchMock).body).not.toHaveProperty("attendees");
    expect(sent(fetchMock).body).toHaveProperty("conferenceData");
  });

  it("patch without a Meet request leaves conferenceData out and clears a removed location", async () => {
    const fetchMock = reply(200, event());
    await client.patch("ev1", { ...body, location: null, meetRequestId: null }, signal);
    const request = sent(fetchMock);
    expect(request.url).toBe(`${EVENTS}/ev1?sendUpdates=all&conferenceDataVersion=1`);
    expect(request.method).toBe("PATCH");
    expect(request.body).not.toHaveProperty("conferenceData");
    expect(request.body).not.toHaveProperty("attendees");
    expect(request.body).not.toHaveProperty("guestsCanModify");
    expect(request.body).not.toHaveProperty("reminders");
    expect(request.body).toHaveProperty("location", "");
  });

  it("remove deletes with sendUpdates and accepts an empty 204", async () => {
    const fetchMock = reply(204);
    expect(await client.remove("ev1", signal)).toEqual({ ok: true, value: undefined });
    expect(sent(fetchMock)).toMatchObject({
      url: `${EVENTS}/ev1?sendUpdates=all`,
      method: "DELETE",
    });
  });

  it("get reads one event", async () => {
    const fetchMock = reply(200, event());
    await client.get("ev1", signal);
    expect(sent(fetchMock)).toMatchObject({ url: `${EVENTS}/ev1`, method: "GET" });
  });
});

describe("event contents", () => {
  it("returns what the event holds, with times as instants", async () => {
    reply(
      200,
      event({
        summary: "Intro",
        description: "Manage",
        location: "Room 1",
        start: { dateTime: "2027-01-04T11:00:00+01:00" },
        end: { dateTime: "2027-01-04T11:30:00+01:00" },
      }),
    );

    expect(await client.get("ev1", signal)).toMatchObject({
      ok: true,
      value: {
        summary: "Intro",
        description: "Manage",
        location: "Room 1",
        start: new Date("2027-01-04T10:00:00.000Z"),
        end: new Date("2027-01-04T10:30:00.000Z"),
      },
    });
  });

  it("reads omitted text as empty and omitted times as none", async () => {
    reply(200, event());

    expect(await client.get("ev1", signal)).toMatchObject({
      ok: true,
      value: { summary: "", description: "", location: "", start: null, end: null },
    });
  });

  it("ends an all-day event when its last day ends in the zone furthest behind", async () => {
    reply(200, event({ start: { date: "2027-01-04" }, end: { date: "2027-01-05" } }));

    expect(await client.get("ev1", signal)).toMatchObject({
      ok: true,
      value: { start: null, end: new Date("2027-01-05T12:00:00.000Z") },
    });
  });
});

describe("conference state", () => {
  const request = (statusCode: string) => ({
    conferenceData: { createRequest: { status: { statusCode } } },
  });

  it.each([
    ["ready", { hangoutLink: "https://meet.google.com/abc" }],
    ["pending", request("pending")],
    ["failed", request("failure")],
    ["none", request("success")],
    ["none", {}],
  ])("reads %s", async (conference, extra) => {
    reply(200, event(extra));
    expect(await client.get("ev1", signal)).toMatchObject({ ok: true, value: { conference } });
  });
});
