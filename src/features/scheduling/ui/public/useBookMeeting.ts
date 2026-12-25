"use client";
import { useMutation } from "@tanstack/react-query";
import { useRef } from "react";
import type { PublicBookingView } from "../../publicView";
import { type BookingDetails, bookMeeting, type PublicAnswer, writeSignal } from "./publicApi";

type Attempt = Omit<BookingDetails, "idempotencyKey">;

function contentOf({ start, name, email, answers }: Attempt): string {
  return JSON.stringify([start, name, email, answers]);
}

export function useBookMeeting(
  token: string,
  onAnswer: (answer: PublicAnswer<PublicBookingView>, start: string) => void,
) {
  const last = useRef<{ content: string; key: string } | null>(null);
  const { mutate, isPending } = useMutation({
    mutationFn: (details: BookingDetails) => bookMeeting(token, details, writeSignal()),
    networkMode: "always",
    onSuccess: (answer, { start }) => onAnswer(answer, start),
  });
  return {
    pending: isPending,
    book: (attempt: Attempt) => {
      const content = contentOf(attempt);
      if (last.current?.content !== content) {
        last.current = { content, key: crypto.randomUUID() };
      }
      mutate({ ...attempt, idempotencyKey: last.current.key });
    },
  };
}
