import { describe, expect, it } from "vitest";
import { renderNotificationEmail } from "./email/render";
import { meetingText } from "./meeting";
import { notificationHref } from "./ui/deepLink";

const TYPE_OF = {
  booked: "meeting_booked",
  rescheduled: "meeting_changed",
  cancelled: "meeting_changed",
  invite_failed: "meeting_invite_failed",
  meet_refused: "meeting_invite_failed",
  removal_failed: "meeting_invite_failed",
  not_checked: "meeting_invite_failed",
} as const;

type Event = keyof typeof TYPE_OF;

function row(event: Event, over: { activityId?: string | null; dealId?: string | null } = {}) {
  const { activityId = "a1", dealId = "d1" } = over;
  return {
    id: "n1",
    userId: "u1",
    type: TYPE_OF[event],
    entityType: dealId === null ? null : "deal",
    entityId: dealId,
    actorId: null,
    payload: {
      event,
      activityId,
      meetingName: "Intro call",
      inviteeName: "Jane Doe",
      startsAt: "2030-01-08T10:00:00.000Z",
    },
    readAt: null,
    createdAt: "2030-01-07T08:00:00.000Z",
    band: "today" as const,
  };
}

const TEXT: Record<Event, string> = {
  booked: "Jane Doe booked Intro call",
  rescheduled: "Jane Doe moved Intro call",
  cancelled: "Jane Doe cancelled Intro call",
  invite_failed: "The calendar invite for Intro call was not sent",
  meet_refused: "Google did not create a Meet link for Intro call",
  removal_failed: "Google Calendar may still show Intro call, which was cancelled",
  not_checked:
    "Google Calendar could not be checked for Intro call. If the event still needs changing, change it there.",
};

const EVENTS = Object.keys(TYPE_OF) as Event[];
const opensActivity = EVENTS.filter((event) => event !== "cancelled" && event !== "removal_failed");

const emailText = (r: ReturnType<typeof row>) => renderNotificationEmail(r, "Nick").text;

describe("meeting notifications", () => {
  it.each(EVENTS)("words %s for the bell and the email subject", (event) => {
    expect(meetingText(row(event).payload)).toBe(TEXT[event]);
    expect(renderNotificationEmail(row(event), "Nick").subject).toBe(TEXT[event]);
  });

  it.each(opensActivity)("opens the activity for %s, in app and in email", (event) => {
    expect(notificationHref(row(event))).toBe("/activities/calendar?activity=a1");
    expect(emailText(row(event))).toContain("/activities/calendar?activity=a1");
  });

  it.each([
    ["cancelled", { dealId: "d1" }, "/deals/d1"],
    ["cancelled", { dealId: null }, "/activities/scheduler"],
    ["invite_failed", { activityId: null }, "/deals/d1"],
    ["invite_failed", { activityId: null, dealId: null }, "/activities/scheduler"],
    ["removal_failed", { dealId: "d1" }, "/deals/d1"],
    ["removal_failed", { dealId: null }, "/activities/scheduler"],
  ] as const)("routes %s with %o to %s", (event, over, path) => {
    expect(notificationHref(row(event, over))).toBe(path);
    expect(emailText(row(event, over))).toContain(path);
  });

  it.each([
    "booked",
    "removal_failed",
  ] as const)("puts meeting, invitee and local time in the %s email", (event) => {
    const { text } = renderNotificationEmail(row(event), "Nick", {
      actorName: null,
      timeZone: "Europe/Berlin",
      record: null,
      dealValue: null,
      activity: null,
      excerpt: null,
      trackedEmail: null,
      receivedEmail: null,
    });

    expect(text).toContain("Meeting: Intro call");
    expect(text).toContain("Invitee: Jane Doe");
    expect(text).toContain("Time: Tue, Jan 8, 2030, 11:00 AM (Europe/Berlin)");
  });

  it("falls back to the type's label and the calendar for a payload it cannot read", () => {
    const broken = { ...row("booked", { dealId: null }), payload: {} };

    expect(meetingText(broken.payload)).toBeNull();
    expect(notificationHref(broken)).toBe("/activities/calendar");
    expect(renderNotificationEmail(broken, "Nick").subject).toBe("Meeting booked");
  });
});
