"use client";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { ERROR_IDS } from "@/constants/errorIds";
import type { PublicBookingView } from "../../publicView";
import {
  cancelMeeting,
  manageApiPath,
  moveMeeting,
  type PublicFailure,
  writeSignal,
} from "./publicApi";
import { type BookableWindow, useSlotPicker } from "./useSlotPicker";
import { useStepHistory } from "./useStepHistory";

export type Standing = "open" | "cancelled" | "started";

function standingOf({ canCancel, cancelled }: PublicBookingView): Standing {
  if (cancelled) return "cancelled";
  return canCancel ? "open" : "started";
}

function standingAfter(failure: PublicFailure | null): Standing | null {
  if (failure?.id === ERROR_IDS.SCHED_BOOKING_CANCELLED) return "cancelled";
  return failure?.id === ERROR_IDS.SCHED_BOOKING_STARTED ? "started" : null;
}

interface ManagedMeetingOptions {
  token: string;
  view: PublicBookingView;
  window: BookableWindow;
}

export function useManagedMeeting({ token, view, window: bookable }: ManagedMeetingOptions) {
  const [booking, setBooking] = useState(view);
  const [known, setKnown] = useState<Standing>(() => standingOf(view));
  const [moved, setMoved] = useState(false);
  const [picking, setPicking] = useState(false);
  const [keptTime, setKeptTime] = useState(false);
  const [start, setStart] = useState<string | null>(null);
  const [failure, setFailure] = useState<PublicFailure | null>(null);
  const picker = useSlotPicker({
    basePath: manageApiPath(token),
    window: bookable,
    active: picking && start === null,
    currentStart: booking.startsAt,
  });
  const standing = standingAfter(picker.failure) ?? known;

  function choose(next: { picking: boolean; start: string | null }): void {
    setFailure(null);
    setMoved(false);
    setPicking(next.picking);
    setKeptTime(!next.picking);
    setStart(next.start);
  }

  const { enterStep, leaveStep } = useStepHistory((reached) => {
    if (standing !== "open" || reached === booking.startsAt) return false;
    if (reached !== null && picker.isTaken(reached)) return false;
    choose({ picking: true, start: reached });
    return true;
  });

  function close(next: Standing): void {
    setKnown(next);
    setPicking(false);
    leaveStep();
  }

  function refuse(error: PublicFailure): void {
    const next = standingAfter(error);
    if (next === null) setFailure(error);
    else close(next);
  }

  const cancelling = useMutation({
    mutationFn: () => cancelMeeting(token, writeSignal()),
    networkMode: "always",
    onSuccess: (answer) => (answer.ok ? close("cancelled") : refuse(answer.error)),
  });

  const moving = useMutation({
    mutationFn: (wanted: string) => moveMeeting(token, wanted, writeSignal()),
    networkMode: "always",
    onSuccess: (answer, wanted) => {
      if (answer.ok) {
        setBooking(answer.value);
        setMoved(true);
        setPicking(false);
        setStart(null);
        leaveStep();
        return;
      }
      refuse(answer.error);
      if (answer.error.id !== ERROR_IDS.SCHED_SLOT_TAKEN) return;
      picker.dropTaken(wanted);
      setStart(null);
      leaveStep();
    },
  });

  return {
    booking,
    standing,
    moved,
    keptTime,
    picking: picking && standing === "open",
    start,
    failure,
    picker,
    cancelling: cancelling.isPending,
    moving: moving.isPending,
    startPicking: () => choose({ picking: true, start: null }),
    pick: (picked: string) => {
      choose({ picking: true, start: picked });
      enterStep(picked);
    },
    backToTimes: () => {
      choose({ picking: true, start: null });
      leaveStep();
    },
    stopPicking: () => {
      choose({ picking: false, start: null });
      leaveStep();
    },
    cancel: () => {
      setFailure(null);
      setMoved(false);
      cancelling.mutate();
    },
    move: (wanted: string) => {
      setFailure(null);
      moving.mutate(wanted);
    },
  };
}

export type ManagedMeeting = ReturnType<typeof useManagedMeeting>;
