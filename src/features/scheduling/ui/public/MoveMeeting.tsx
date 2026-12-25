"use client";
import { ArrowLeft } from "lucide-react";
import type React from "react";
import { Alert, AlertDescription } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { MeetingWhen } from "./MeetingWhen";
import { SlotPicker } from "./SlotPicker";
import { changeFailureMessage, PUBLIC_STRINGS } from "./strings";
import { useFocusOnMount } from "./useFocusOnMount";
import type { ManagedMeeting } from "./useManagedMeeting";
import { slotLabel, type VisitorClock } from "./visitorTime";

const T = PUBLIC_STRINGS.manage;

function endFor(booking: ManagedMeeting["booking"], start: string): string {
  const length = Date.parse(booking.endsAt) - Date.parse(booking.startsAt);
  return new Date(Date.parse(start) + length).toISOString();
}

function MoveCheck({
  meeting,
  start,
  clock,
}: {
  meeting: ManagedMeeting;
  start: string;
  clock: VisitorClock;
}): React.ReactNode {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const { booking, moving, failure } = meeting;
  return (
    <div className="space-y-5 motion-safe:animate-in motion-safe:fade-in-0">
      <Button
        variant="ghost"
        onClick={meeting.backToTimes}
        disabled={moving}
        className="-ml-2.5 h-11 px-2.5 text-link hover:text-link md:h-9"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        {PUBLIC_STRINGS.form.changeTime}
      </Button>
      <h2 ref={headingRef} tabIndex={-1} className="text-base font-semibold outline-none">
        {T.moveHeading}
      </h2>
      <dl className="space-y-4 rounded-md bg-muted p-4">
        <div className="space-y-1">
          <dt className="text-xs font-medium text-muted-foreground">{T.from}</dt>
          <dd>
            <MeetingWhen booking={booking} clock={clock} struck />
          </dd>
        </div>
        <div className="space-y-1">
          <dt className="text-xs font-medium text-muted-foreground">{T.to}</dt>
          <dd>
            <MeetingWhen
              booking={{ startsAt: start, endsAt: endFor(booking, start) }}
              clock={clock}
            />
          </dd>
        </div>
      </dl>
      {failure !== null && (
        <Alert variant="destructive">
          <AlertDescription>{changeFailureMessage(failure, booking.hostName)}</AlertDescription>
        </Alert>
      )}
      <Button onClick={() => meeting.move(start)} disabled={moving} className="h-11 w-full">
        {moving ? T.moving : T.move(slotLabel(start, clock))}
      </Button>
    </div>
  );
}

export function MoveMeeting({ meeting }: { meeting: ManagedMeeting }): React.ReactNode {
  const { booking, picker, start, failure } = meeting;
  if (start !== null && picker.clock !== null) {
    return <MoveCheck meeting={meeting} start={start} clock={picker.clock} />;
  }
  return (
    <SlotPicker
      picker={picker}
      notice={failure === null ? null : changeFailureMessage(failure, booking.hostName)}
      onPick={meeting.pick}
      takesFocus
    />
  );
}
