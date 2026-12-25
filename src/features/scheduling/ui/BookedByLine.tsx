"use client";
import type React from "react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { ERROR_IDS } from "@/constants/errorIds";
import { formatUserName } from "@/features/identity/formatUserName";
import { actionFailureMessage, settleAction } from "@/lib/actionFailure";
import { readCsrfToken } from "@/utils/csrfCookie";
import { resendInviteAction } from "../actions";
import type { ActivityBooking } from "../bookingForActivity";
import { inviteProblem, resendInviteCopy } from "./failureCopy";
import { SCHEDULER_STRINGS } from "./strings";

const T = SCHEDULER_STRINGS.booking;

export function BookedByLine({
  activityId,
  booking,
  onSent,
}: {
  activityId: string;
  booking: ActivityBooking;
  onSent: () => void;
}): React.ReactNode {
  const [resentRevision, setResentRevision] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const hostName = formatUserName(booking.hostName);
  const beingResent = booking.invite === "not_sent" && booking.revision === resentRevision;
  const invite = beingResent ? "sending" : booking.invite;
  const withoutMeet = invite === "sent" && booking.reason === ERROR_IDS.SCHED_MEET_REFUSED;

  async function sendAgain(): Promise<void> {
    setPending(true);
    setFailure(null);
    const result = await settleAction(() => resendInviteAction({ activityId }, readCsrfToken()));
    setPending(false);
    if (!result.ok) {
      setFailure(actionFailureMessage(resendInviteCopy(hostName), result.error));
      return;
    }
    setResentRevision(booking.revision);
    onSent();
  }

  return (
    <div className="min-w-0 space-y-0.5 text-pretty wrap-anywhere">
      <p>
        {T.bookedBy} <span className="font-medium text-foreground">{booking.inviteeName}</span> (
        {booking.inviteeEmail})
      </p>
      {invite === "not_sent" ? (
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0">
            <span className="font-medium text-destructive">
              {booking.isOver ? T.notUpdated : T.invite.not_sent}
            </span>
            {booking.reason !== null && ` ${inviteProblem(booking.reason, hostName)}`}
          </p>
          {booking.canResend && (
            <Button
              variant="outline"
              size="sm"
              className="h-7 shrink-0 text-xs text-foreground"
              disabled={pending}
              onClick={() => void sendAgain()}
            >
              {pending ? T.sending : T.sendAgain}
            </Button>
          )}
        </div>
      ) : (
        <p>{withoutMeet ? T.sentWithoutMeet : T.invite[invite]}</p>
      )}
      {failure !== null && (
        <p role="alert" className="text-destructive">
          {failure}
        </p>
      )}
      {!booking.hostIsAssignee && <p>{T.staysOn(hostName)}</p>}
    </div>
  );
}
