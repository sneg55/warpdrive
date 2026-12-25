"use client";
import type React from "react";
import { trpc } from "@/lib/trpc-client";
import { BookedByLine } from "./BookedByLine";
import { deletionConsequence } from "./deletionConsequence";
import { SCHEDULER_STRINGS } from "./strings";

const T = SCHEDULER_STRINGS.booking;

export function ActivityBookingDetails({ activityId }: { activityId: string }): React.ReactNode {
  const utils = trpc.useUtils();
  const { data: booking, isError } = trpc.scheduling.bookingForActivity.useQuery(
    { activityId },
    { staleTime: 0 },
  );
  if (booking == null) {
    return isError ? (
      <p role="status" className="text-muted-foreground">
        {T.readFailed}
      </p>
    ) : null;
  }
  const consequence = deletionConsequence(booking);
  return (
    <div className="space-y-2 rounded-md border px-3 py-2 text-muted-foreground">
      <BookedByLine
        activityId={activityId}
        booking={booking}
        onSent={() => void utils.scheduling.bookingForActivity.invalidate({ activityId })}
      />
      {booking.videoUrl !== null && (
        <a
          href={booking.videoUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block text-link hover:underline"
        >
          {T.joinVideo}
        </a>
      )}
      {booking.answers.length > 0 && (
        <dl className="space-y-2">
          {booking.answers.map(({ fieldId, label, value }) => (
            <div key={fieldId} className="text-pretty wrap-anywhere">
              <dt className="text-xs">{label}</dt>
              <dd className="text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {consequence !== null && <p className="text-pretty wrap-anywhere">{consequence}</p>}
    </div>
  );
}
