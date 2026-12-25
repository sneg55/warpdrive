"use client";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { ERROR_IDS } from "@/constants/errorIds";
import { type PublicFailure, requestEmailCode, writeSignal } from "./publicApi";

export function useEmailCode(
  token: string,
  a: { needed: boolean; onSent: () => void; onFailure: (failure: PublicFailure) => void },
) {
  const [demanded, setDemanded] = useState(false);
  const [sent, setSent] = useState<{ to: string; times: number } | null>(null);
  const { mutate, isPending } = useMutation({
    mutationFn: (email: string) => requestEmailCode(token, email, writeSignal()),
    networkMode: "always",
    onSuccess: (answer, email) => {
      const hasEarlierCode = !answer.ok && answer.error.id === ERROR_IDS.SCHED_TOO_MANY_CODES;
      if (answer.ok || (hasEarlierCode && sent?.to !== email)) {
        setSent((before) => ({ to: email, times: (before?.times ?? 0) + 1 }));
      }
      if (answer.ok) {
        a.onSent();
        return;
      }
      if (answer.error.id === ERROR_IDS.SCHED_QUESTIONS_CHANGED) setDemanded(false);
      a.onFailure(answer.error);
    },
  });
  const needed = a.needed || demanded;

  function stateFor(email: string) {
    if (!needed) return { state: "unneeded" } as const;
    if (sent?.to === email)
      return { state: "sent", times: sent.times, resending: isPending } as const;
    return { state: isPending ? "sending" : "unsent" } as const;
  }

  return {
    stateFor,
    request: mutate,
    demand: (email: string) => {
      setDemanded(true);
      mutate(email);
    },
  };
}
