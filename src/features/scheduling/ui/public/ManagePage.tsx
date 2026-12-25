"use client";
import "./zodWithoutEval";
import type React from "react";
import { useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Alert, AlertDescription } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import type { PublicBookingView } from "../../publicView";
import { MeetingWhen } from "./MeetingWhen";
import { MoveMeeting } from "./MoveMeeting";
import { NarrowCard, SplitCard } from "./PublicCard";
import { changeFailureMessage, PUBLIC_STRINGS } from "./strings";
import { useFocusOnMount } from "./useFocusOnMount";
import { type ManagedMeeting, useManagedMeeting } from "./useManagedMeeting";
import type { BookableWindow } from "./useSlotPicker";

const T = PUBLIC_STRINGS.manage;
const ACTION = "h-11 flex-1 md:h-9 md:flex-none";

function Notice({
  title,
  body,
  takesFocus,
}: {
  title: string;
  body?: string;
  takesFocus: boolean;
}): React.ReactNode {
  const ref = useFocusOnMount<HTMLDivElement>(takesFocus);
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="status"
      className="space-y-1 rounded-md bg-muted px-4 py-3 text-sm outline-none"
    >
      <p className="font-semibold">{title}</p>
      {body !== undefined && <p className="text-muted-foreground">{body}</p>}
    </div>
  );
}

function Details({ meeting }: { meeting: ManagedMeeting }): React.ReactNode {
  const { booking, picker, standing } = meeting;
  return (
    <div className="space-y-4 text-sm [overflow-wrap:anywhere]">
      <div className="space-y-1">
        <h1 className="text-display leading-tight tracking-tight">{booking.meetingName}</h1>
        <p className="text-muted-foreground">{T.withHost(booking.hostName)}</p>
      </div>
      <MeetingWhen booking={booking} clock={picker.clock} struck={standing === "cancelled"} />
      <p className="text-muted-foreground">{T.bookedWith(booking.inviteeEmail)}</p>
    </div>
  );
}

function Actions({ meeting }: { meeting: ManagedMeeting }): React.ReactNode {
  const [asking, setAsking] = useState(false);
  const { booking, cancelling, keptTime } = meeting;
  const rescheduleRef = useFocusOnMount<HTMLButtonElement>(keptTime);
  return (
    <div className="space-y-4">
      {!booking.canReschedule && <p className="text-sm text-muted-foreground">{T.linkGone}</p>}
      <div className="flex gap-2">
        {booking.canReschedule && (
          <Button
            ref={rescheduleRef}
            onClick={meeting.startPicking}
            disabled={cancelling}
            className={ACTION}
          >
            {T.reschedule}
          </Button>
        )}
        <Button
          variant="outline"
          onClick={() => setAsking(true)}
          disabled={cancelling}
          className={ACTION}
        >
          {cancelling ? T.cancelling : T.cancel}
        </Button>
      </div>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={T.confirmTitle}
        description={booking.hostIsTold ? T.confirmBodyTelling(booking.hostName) : T.confirmBody}
        confirmLabel={T.confirm}
        cancelLabel={T.keep}
        destructive
        onConfirm={meeting.cancel}
      />
    </div>
  );
}

export function ManagePage(props: {
  token: string;
  view: PublicBookingView;
  window: BookableWindow;
}): React.ReactNode {
  const meeting = useManagedMeeting(props);
  const { booking, moved, failure, standing } = meeting;

  if (meeting.picking) {
    return (
      <SplitCard
        details={
          <div className="space-y-5">
            <Details meeting={meeting} />
            <Button
              variant="outline"
              onClick={meeting.stopPicking}
              disabled={meeting.moving}
              className="h-11 w-full md:h-9"
            >
              {T.keepTime}
            </Button>
          </div>
        }
      >
        <MoveMeeting meeting={meeting} />
      </SplitCard>
    );
  }
  return (
    <NarrowCard className="space-y-6">
      {moved && <Notice title={T.moved} body={T.movedInvite(booking.inviteeEmail)} takesFocus />}
      {standing !== "open" && (
        <Notice title={PUBLIC_STRINGS[standing]} takesFocus={props.view.canCancel} />
      )}
      <Details meeting={meeting} />
      {failure !== null && (
        <Alert variant="destructive">
          <AlertDescription>{changeFailureMessage(failure, booking.hostName)}</AlertDescription>
        </Alert>
      )}
      {standing === "open" && <Actions meeting={meeting} />}
    </NarrowCard>
  );
}
