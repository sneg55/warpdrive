"use client";

import { useState } from "react";
import { useActionError } from "@/components/shell/ActionErrorProvider";
import { EmptyState } from "@/components/ui/EmptyState";
import { NUMERIC_DATE_TIME_FORMAT } from "@/constants/dateFormats";
import { ROW_ACTION_BUTTON } from "@/constants/formStyles";
import { formatDateTime } from "@/lib/formatDateTime";
import { trpc } from "@/lib/trpc-client";
import { useViewerZone } from "@/lib/useViewerZone";
import { readCsrfToken } from "@/utils/csrfCookie";
import { cancelOutboxAction } from "./folderActions";
import type { OutboxItem } from "./outboxReads";

const QUIET_ERROR_STATUSES: readonly string[] = ["waiting_for_limit", "sending"];

function statusLabel(item: OutboxItem, zone: string | null): string {
  const formatTime = (iso: string): string =>
    zone === null ? "" : formatDateTime(iso, zone, NUMERIC_DATE_TIME_FORMAT);
  const { status, scheduledAt, nextAttemptAt } = item;
  if (status === "waiting_for_limit" && nextAttemptAt !== null) {
    return zone === null ? "" : `Waiting for sending limit, sends at ${formatTime(nextAttemptAt)}`;
  }
  if (scheduledAt !== null) return zone === null ? "" : `Scheduled ${formatTime(scheduledAt)}`;
  if (status === "needs_review") return "Needs review";
  if (status === "sending") return "Sending";
  return "Queued to send";
}

function isCancelable(status: string, scheduledAt: string | null): boolean {
  if (status === "sending" || status === "needs_review") return false;
  return status === "pending" || status === "waiting_for_limit" || scheduledAt !== null;
}

export function OutboxList(): React.ReactNode {
  const utils = trpc.useUtils();
  const { data: items = [] } = trpc.email.folders.outbox.useQuery();
  const [busyId, setBusyId] = useState<string | null>(null);
  const reportError = useActionError();
  const zone = useViewerZone();

  async function cancel(id: string): Promise<void> {
    setBusyId(id);
    const res = await cancelOutboxAction(readCsrfToken(), { attemptId: id });
    setBusyId(null);
    if (res.ok) void utils.email.folders.outbox.invalidate();
    else reportError(res.error);
  }

  if (items.length === 0) {
    return <EmptyState title="Nothing queued to send." />;
  }
  return (
    <ul className="divide-y">
      {items.map((it) => (
        <li key={it.id} className="flex items-start justify-between gap-2 p-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{it.subject ?? "(no subject)"}</p>
            <p className="truncate text-xs text-muted-foreground">{it.to.join(", ")}</p>
            <p className="text-xs text-muted-foreground tabular-nums">{statusLabel(it, zone)}</p>
            {it.errorId !== null && !QUIET_ERROR_STATUSES.includes(it.status) && (
              <p className="text-xs text-destructive">{it.errorId}</p>
            )}
          </div>
          {isCancelable(it.status, it.scheduledAt) ? (
            <button
              type="button"
              disabled={busyId === it.id}
              onClick={() => void cancel(it.id)}
              className={ROW_ACTION_BUTTON}
            >
              Cancel
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
