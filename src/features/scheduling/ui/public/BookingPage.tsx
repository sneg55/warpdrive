"use client";
import "./zodWithoutEval";
import { useRouter } from "next/navigation";
import type React from "react";
import { useState, useTransition } from "react";
import { ERROR_IDS } from "@/constants/errorIds";
import type { PublicBookingView, PublicLinkView } from "../../publicView";
import { Closed } from "./Closed";
import { Confirmation } from "./Confirmation";
import { InviteeForm } from "./InviteeForm";
import { answersOf, EMPTY_DRAFT } from "./inviteeDraft";
import { MeetingDetails } from "./MeetingDetails";
import { SplitCard } from "./PublicCard";
import { bookingApiPath, type PublicFailure } from "./publicApi";
import { SlotPicker } from "./SlotPicker";
import { changeFailureMessage } from "./strings";
import { Unavailable } from "./Unavailable";
import { useBookMeeting } from "./useBookMeeting";
import { useEmailCode } from "./useEmailCode";
import { type BookableWindow, useSlotPicker } from "./useSlotPicker";
import { useStepHistory } from "./useStepHistory";

export function BookingPage({
  token,
  view,
  window: bookable,
}: {
  token: string;
  view: PublicLinkView;
  window: BookableWindow;
}): React.ReactNode {
  const router = useRouter();
  const [reloading, reloadQuestions] = useTransition();
  const [start, setStart] = useState<string | null>(null);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [failure, setFailure] = useState<PublicFailure | null>(null);
  const [booked, setBooked] = useState<PublicBookingView | null>(null);
  const [refusedAsClosed, setRefusedAsClosed] = useState(false);
  const [returned, setReturned] = useState(false);
  const picker = useSlotPicker({
    basePath: bookingApiPath(token),
    window: bookable,
    active: start === null && booked === null,
  });
  const closed = refusedAsClosed || picker.failure?.id === ERROR_IDS.SCHED_LINK_CLOSED;

  function showStep(next: string | null): void {
    setFailure(null);
    setStart(next);
    setReturned(true);
  }

  const { enterStep, leaveStep } = useStepHistory((reached) => {
    if (booked !== null || closed) return false;
    if (reached !== null && picker.isTaken(reached)) return false;
    showStep(reached);
    return true;
  });

  function explain(refused: PublicFailure): void {
    setFailure(refused);
    if (refused.id === ERROR_IDS.SCHED_QUESTIONS_CHANGED) {
      reloadQuestions(() => router.refresh());
    }
    if (refused.id === ERROR_IDS.SCHED_LINK_CLOSED) {
      setRefusedAsClosed(true);
      leaveStep();
    }
  }

  const email = draft.email.trim();
  const emailCode = useEmailCode(token, {
    needed: view.requiresEmailCode,
    onSent: () => setDraft((before) => ({ ...before, code: "" })),
    onFailure: explain,
  });
  const code = emailCode.stateFor(email);

  const { pending, book } = useBookMeeting(token, (answer, sentStart) => {
    if (answer.ok) {
      setBooked(answer.value);
      leaveStep();
      return;
    }
    if (answer.error.id === ERROR_IDS.SCHED_CODE_REQUIRED) {
      emailCode.demand(email);
      return;
    }
    explain(answer.error);
    if (answer.error.id === ERROR_IDS.SCHED_SLOT_TAKEN) {
      picker.dropTaken(sentStart);
      setStart(null);
      setReturned(true);
      leaveStep();
    }
  });

  if (booked !== null) return <Confirmation booking={booked} clock={picker.clock} />;
  if (picker.failure?.id === ERROR_IDS.SCHED_UNAVAILABLE && !picker.everLoaded) {
    return <Unavailable reason="unavailable" takesFocus />;
  }

  const message = failure === null ? null : changeFailureMessage(failure, view.hostName);

  function step(): React.ReactNode {
    if (closed) return <Closed takesFocus={picker.everLoaded} />;
    if (start === null || picker.clock === null) {
      return (
        <SlotPicker
          picker={picker}
          notice={message}
          takesFocus={returned}
          onPick={(picked) => {
            showStep(picked);
            enterStep(picked);
          }}
        />
      );
    }
    const { zone } = picker.clock;
    return (
      <InviteeForm
        fields={view.inviteeFields}
        start={start}
        clock={picker.clock}
        draft={draft}
        onDraftChange={setDraft}
        code={code}
        onResendCode={() => {
          setFailure(null);
          emailCode.request(email);
        }}
        pending={pending || reloading}
        failure={message}
        onBack={() => {
          showStep(null);
          leaveStep();
        }}
        onSubmit={() => {
          setFailure(null);
          if (code.state === "unsent") {
            emailCode.request(email);
            return;
          }
          book({
            start,
            name: draft.name.trim(),
            email,
            timeZone: zone,
            answers: answersOf(view.inviteeFields, draft),
            ...(code.state === "sent" ? { code: draft.code.trim() } : {}),
          });
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <SplitCard details={<MeetingDetails view={view} />}>{step()}</SplitCard>
      {view.footer !== null && (
        <p className="mx-auto max-w-4xl whitespace-pre-line px-4 text-center text-sm text-muted-foreground [overflow-wrap:anywhere]">
          {view.footer}
        </p>
      )}
    </div>
  );
}
