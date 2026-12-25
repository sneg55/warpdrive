import { MANAGE_PAGE_PREFIX, type VIDEO_MODE } from "@/constants/scheduling";
import type { Activity } from "@/db/schema";
import type { SchedulingBooking, SchedulingLink } from "@/db/schema/scheduling";
import type { HydratedActor } from "@/server/hydrateActor";
import { acceptsReschedule, isCancelled, rescheduleRefusal } from "./managedBooking";
import { meetingInterval } from "./meetingInterval";
import type { PublicLink } from "./publicLink";
import { inviteeFieldsSchema } from "./schemas";
import { parseColumn } from "./slots";

type VideoMode = (typeof VIDEO_MODE)[number];

export interface PublicLinkView {
  hostName: string;
  meetingName: string;
  durationMinutes: number;
  description: string | null;
  location: string | null;
  companyName: string | null;
  footer: string | null;
  videoMode: VideoMode;
  requiresEmailCode: boolean;
  inviteeFields: { id: string; label: string; required: boolean }[];
}

export interface PublicBookingView {
  meetingName: string;
  hostName: string;
  hostIsTold: boolean;
  startsAt: string;
  endsAt: string;
  inviteeEmail: string;
  managePath: string;
  canReschedule: boolean;
  canCancel: boolean;
  cancelled: boolean;
}

export interface BookingViewSource {
  booking: SchedulingBooking;
  activity: Activity;
  link: Pick<SchedulingLink, "deletedAt">;
  host: HydratedActor | null;
  hostName: string;
  schedulerOn: boolean;
}

export function publicLinkView({ link, host }: PublicLink): PublicLinkView {
  const fields = parseColumn(inviteeFieldsSchema, link.inviteeFields, link.id);
  return {
    hostName: host.name,
    meetingName: link.meetingName,
    durationMinutes: link.durationMinutes,
    description: link.description,
    location: link.location,
    companyName: link.companyName,
    footer: link.footer,
    videoMode: link.videoMode,
    requiresEmailCode: link.requiresEmailCode,
    inviteeFields: fields.map(({ id, label, required }) => ({ id, label, required })),
  };
}

export function publicBookingView(source: BookingViewSource, now: Date): PublicBookingView {
  const { booking, activity, hostName } = source;
  const { start, end } = meetingInterval(activity, booking);
  const canCancel = rescheduleRefusal(source, now) === null;
  return {
    meetingName: booking.meetingName,
    hostName,
    hostIsTold: source.host !== null,
    startsAt: start.toISOString(),
    endsAt: end.toISOString(),
    inviteeEmail: booking.inviteeEmail,
    managePath: `${MANAGE_PAGE_PREFIX}${booking.manageToken}`,
    canReschedule: canCancel && acceptsReschedule(source),
    canCancel,
    cancelled: isCancelled(source),
  };
}
