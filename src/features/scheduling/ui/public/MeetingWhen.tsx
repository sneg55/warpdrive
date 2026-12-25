"use client";
import type React from "react";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/utils";
import type { PublicBookingView } from "../../publicView";
import { rangeLabel, type VisitorClock, zoneWithOffset } from "./visitorTime";

export function MeetingWhen({
  booking,
  clock,
  struck = false,
}: {
  booking: Pick<PublicBookingView, "startsAt" | "endsAt">;
  clock: VisitorClock | null;
  struck?: boolean;
}): React.ReactNode {
  if (clock === null) return <Skeleton className="h-10 w-56 motion-reduce:animate-none" />;
  return (
    <div className="text-sm">
      <p className={cn("font-semibold", struck && "text-muted-foreground line-through")}>
        {rangeLabel(booking, clock)}
      </p>
      <p className="text-muted-foreground">{zoneWithOffset(booking.startsAt, clock.zone)}</p>
    </div>
  );
}
