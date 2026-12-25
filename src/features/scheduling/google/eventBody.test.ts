import { describe, expect, it } from "vitest";
import { env } from "@/config/env";
import type { Activity } from "@/db/schema";
import type { SchedulingBooking } from "@/db/schema/scheduling";
import { eventBody } from "./eventBody";

const activity = {
  id: "a1",
  dueAt: new Date("2030-01-08T10:00:00.000Z"),
  endAt: new Date("2030-01-08T10:45:00.000Z"),
  durationMinutes: 30,
  location: "Room 4",
  videoCallUrl: "https://zoom.example.com/room",
} as Activity;

const booking = {
  meetingName: "Intro call",
  inviteeName: "Jane Doe",
  inviteeEmail: "jane@example.com",
  description: "Bring your deck.",
  durationMinutes: 30,
  manageToken: "tok3n",
  answers: [{ fieldId: "f1", label: "Budget", value: "secret-budget" }],
} as SchedulingBooking;

const source = {
  booking,
  activity,
  hostName: "Nick Sawinyh",
  ownMeetLink: null,
  meetRequestId: "r",
};

describe("eventBody", () => {
  it("names the meeting and both people, and carries place, time and guest", () => {
    expect(eventBody(source)).toMatchObject({
      summary: "Intro call: Jane Doe and Nick Sawinyh",
      location: "Room 4",
      start: activity.dueAt,
      end: activity.endAt,
      attendeeEmail: "jane@example.com",
      attendeeName: "Jane Doe",
      meetRequestId: "r",
    });
  });

  it("describes the link text, video link and manage link in order, without answers", () => {
    const { description } = eventBody(source);

    expect(description).toBe(
      [
        "Bring your deck.",
        "Video call: https://zoom.example.com/room",
        `Reschedule or cancel: ${env.BASE_URL}/booking/tok3n`,
      ].join("\n\n"),
    );
    expect(description).not.toContain("secret-budget");
  });

  it("leaves out what is absent and the event's own Meet link", () => {
    const own = "https://meet.google.com/abc";
    const { description } = eventBody({
      ...source,
      booking: { ...booking, description: null },
      activity: { ...activity, videoCallUrl: own },
      ownMeetLink: own,
    });

    expect(description).toBe(`Reschedule or cancel: ${env.BASE_URL}/booking/tok3n`);
  });
});
