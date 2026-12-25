"use client";
import { useEffect, useRef, useState } from "react";
import { upcomingMeetingsAction } from "@/features/scheduling/actions";
import { bulkDeletionConsequence } from "@/features/scheduling/ui/deletionConsequence";
import { SCHEDULER_STRINGS } from "@/features/scheduling/ui/strings";
import { settleAction } from "@/lib/actionFailure";
import { readCsrfToken } from "@/utils/csrfCookie";

export interface PendingDeletion {
  ids: string[];
  consequence: string;
}

export function useDeletionCheck(onDelete: (ids: string[]) => void) {
  const [checking, setChecking] = useState(false);
  const [pending, setPending] = useState<PendingDeletion | null>(null);
  const isShown = useRef(false);
  useEffect(() => {
    isShown.current = true;
    return () => {
      isShown.current = false;
    };
  }, []);

  async function check(ids: string[]): Promise<void> {
    setChecking(true);
    const answer = await settleAction(() =>
      upcomingMeetingsAction({ activityIds: ids }, readCsrfToken()),
    );
    if (!isShown.current) return;
    setChecking(false);
    const consequence = answer.ok
      ? bulkDeletionConsequence(answer.value, ids.length)
      : SCHEDULER_STRINGS.booking.deleteSeveralUnchecked;
    if (consequence === null) onDelete(ids);
    else setPending({ ids, consequence });
  }

  return { checking, pending, check, close: () => setPending(null) };
}
