"use client";
import Link from "next/link";
import type React from "react";
import { useState } from "react";
import { Button, buttonVariants } from "@/components/ui/Button";
import { ERROR_IDS, type ErrorId } from "@/constants/errorIds";
import { actionFailureMessage, settleAction } from "@/lib/actionFailure";
import { readCsrfToken } from "@/utils/csrfCookie";
import { connectCalendarStartAction } from "../actions";
import type { CalendarStatus } from "../calendarReads";
import { CONNECT_COPY, calendarProblem } from "./failureCopy";
import { leaveFor } from "./leaveFor";
import { Notice } from "./Notice";
import { SCHEDULER_STRINGS } from "./strings";

const T = SCHEDULER_STRINGS.connection;
const EMAIL_SYNC_PATH = "/settings/email-sync";

const ACCOUNT_LOST: readonly ErrorId[] = [
  ERROR_IDS.GMAIL_GRANT_REVOKED,
  ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED,
];

export function lostAccount(problem: ErrorId | null): boolean {
  return problem !== null && ACCOUNT_LOST.includes(problem);
}

function useConnectCalendar() {
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function connect(): Promise<void> {
    setPending(true);
    setFailure(null);
    const result = await settleAction(() => connectCalendarStartAction(readCsrfToken()));
    if (result.ok) {
      leaveFor(result.value.url);
      return;
    }
    setPending(false);
    setFailure(actionFailureMessage(CONNECT_COPY, result.error));
  }

  const button = (
    <Button disabled={pending} onClick={() => void connect()}>
      {pending ? T.connecting : T.connect}
    </Button>
  );
  const message =
    failure === null ? null : (
      <p role="alert" className="text-destructive">
        {failure}
      </p>
    );
  return { button, message };
}

function EmailSyncLink({ children }: { children: string }): React.ReactNode {
  return (
    <Link href={EMAIL_SYNC_PATH} className={buttonVariants({ variant: "outline" })}>
      {children}
    </Link>
  );
}

export function ConnectCard({
  status,
  id,
}: {
  status: Exclude<CalendarStatus, { state: "ready" }>;
  id?: string;
}): React.ReactNode {
  const { button, message } = useConnectCalendar();
  if (status.state === "needs_gmail") {
    return (
      <Notice
        tone="plain"
        id={id}
        action={
          status.reason === "no_mailbox" ? (
            <EmailSyncLink>{T.openEmailSync}</EmailSyncLink>
          ) : undefined
        }
      >
        <p>{T.needsGmail[status.reason]}</p>
      </Notice>
    );
  }
  return (
    <Notice tone="plain" id={id} action={button}>
      <p>{T.needsPermission}</p>
      {message}
    </Notice>
  );
}

export function ProblemBanner({ problem, id }: { problem: ErrorId; id?: string }): React.ReactNode {
  const { button, message } = useConnectCalendar();
  const denied = problem === ERROR_IDS.SCHED_CALENDAR_DENIED ? button : undefined;
  const action = lostAccount(problem) ? <EmailSyncLink>{T.reconnectGmail}</EmailSyncLink> : denied;
  return (
    <Notice tone="error" role="alert" id={id} action={action}>
      <p>{calendarProblem(problem)}</p>
      <p>{T.linksPaused}</p>
      {message}
    </Notice>
  );
}
