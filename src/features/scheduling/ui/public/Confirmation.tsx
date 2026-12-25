"use client";
import { CircleCheck } from "lucide-react";
import type React from "react";
import { buttonVariants } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import type { PublicBookingView } from "../../publicView";
import { MeetingWhen } from "./MeetingWhen";
import { NarrowCard } from "./PublicCard";
import { PUBLIC_STRINGS } from "./strings";
import { useFocusOnMount } from "./useFocusOnMount";
import type { VisitorClock } from "./visitorTime";

const T = PUBLIC_STRINGS.confirmation;
const LINK = cn(buttonVariants({ variant: "outline" }), "h-11 flex-1 md:h-9 md:flex-none");

export function Confirmation({
  booking,
  clock,
}: {
  booking: PublicBookingView;
  clock: VisitorClock | null;
}): React.ReactNode {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <NarrowCard className="space-y-6 [overflow-wrap:anywhere] motion-safe:animate-in motion-safe:fade-in-0">
      <div className="space-y-2">
        <CircleCheck className="size-8 text-success" aria-hidden="true" />
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-display leading-tight tracking-tight outline-none"
        >
          {T.heading}
        </h1>
        <p className="text-sm text-muted-foreground">{T.invite(booking.inviteeEmail)}</p>
      </div>
      <div className="space-y-2 border-y py-5">
        <p className="text-sm">{PUBLIC_STRINGS.pageTitle(booking.meetingName, booking.hostName)}</p>
        <MeetingWhen booking={booking} clock={clock} />
      </div>
      <div className="flex gap-2">
        {booking.canReschedule && (
          <a href={booking.managePath} className={LINK}>
            {T.reschedule}
          </a>
        )}
        {booking.canCancel && (
          <a href={booking.managePath} className={LINK}>
            {T.cancel}
          </a>
        )}
      </div>
    </NarrowCard>
  );
}
