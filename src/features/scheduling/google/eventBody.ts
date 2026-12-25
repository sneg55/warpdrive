import { env } from "@/config/env";
import { CALENDAR_EVENT_COPY, MANAGE_PAGE_PREFIX } from "@/constants/scheduling";
import type { Activity } from "@/db/schema";
import type { SchedulingBooking } from "@/db/schema/scheduling";
import { meetingInterval } from "../meetingInterval";
import type { EventBody } from "./client";

interface EventSource {
  booking: SchedulingBooking;
  activity: Activity;
  hostName: string;
  ownMeetLink: string | null;
  meetRequestId: string | null;
}

function describe({ booking, activity, ownMeetLink }: EventSource): string {
  const video = activity.videoCallUrl;
  const manage = `${env.BASE_URL}${MANAGE_PAGE_PREFIX}${booking.manageToken}`;
  const fromGoogle = video === ownMeetLink || video === booking.googleMeetUrl;
  return [
    booking.description,
    video === null || fromGoogle ? null : `${CALENDAR_EVENT_COPY.videoCall}: ${video}`,
    `${CALENDAR_EVENT_COPY.manage}: ${manage}`,
  ]
    .filter((part) => part !== null && part !== "")
    .join("\n\n");
}

export function eventBody(source: EventSource): EventBody {
  const { booking, activity, hostName } = source;
  const { start, end } = meetingInterval(activity, booking);
  return {
    summary: `${booking.meetingName}: ${booking.inviteeName} and ${hostName}`,
    description: describe(source),
    location: activity.location,
    start,
    end,
    attendeeEmail: booking.inviteeEmail,
    attendeeName: booking.inviteeName,
    meetRequestId: source.meetRequestId,
  };
}
