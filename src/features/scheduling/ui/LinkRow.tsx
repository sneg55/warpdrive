"use client";
import { MoreHorizontal } from "lucide-react";
import type React from "react";
import { useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CLIPBOARD_STRINGS } from "@/constants/clipboard";
import { BLOCK_CLASS } from "@/features/observability/replayMasking";
import { actionFailureMessage, settleAction } from "@/lib/actionFailure";
import { offerManualCopy } from "@/lib/clipboard/copyWithToast";
import { useCopyToClipboard } from "@/lib/clipboard/useCopyToClipboard";
import { resolveTimeZone } from "@/lib/localDayRange";
import { trpc } from "@/lib/trpc-client";
import { readCsrfToken } from "@/utils/csrfCookie";
import { deleteLinkAction } from "../actions";
import type { LinkListItem } from "../linkSummary";
import { LINK_DELETE_COPY } from "./failureCopy";
import { canStillBeBooked } from "./linkAvailability";
import { whenIn, zoneLabel } from "./ownerTime";
import { SCHEDULER_STRINGS } from "./strings";

const T = SCHEDULER_STRINGS.row;
const CONFIRM = SCHEDULER_STRINGS.deleteDialog;

function Availability({
  link,
  zone,
}: {
  link: LinkListItem;
  zone: string | null;
}): React.ReactNode {
  if (link.kind === "general") {
    const elsewhere = zone !== null && resolveTimeZone(zone) !== link.timeZone;
    return (
      <>
        <span className="tabular-nums">{link.hoursSummary}</span>{" "}
        {elsewhere && link.timeZone !== null && <span>{zoneLabel(link.timeZone)}</span>}
      </>
    );
  }
  if (link.bookedFor !== null) {
    return (
      <>
        <Badge variant="secondary">{T.booked}</Badge>
        {zone !== null && <span className="tabular-nums">{whenIn(link.bookedFor, zone)}</span>}
      </>
    );
  }
  const left = link.openCount ?? 0;
  if (left === 0) return <Badge variant="secondary">{T.noTimesLeft}</Badge>;
  return (
    <>
      <Badge variant="outline">{T.open}</Badge>
      <span className="tabular-nums">{T.timesLeft(left)}</span>
    </>
  );
}

function CopyButton({ link }: { link: LinkListItem }): React.ReactNode {
  const { status, copy } = useCopyToClipboard();
  const label = {
    idle: T.copy,
    copied: CLIPBOARD_STRINGS.copiedLabel,
    failed: CLIPBOARD_STRINGS.failedLabel,
  }[status];

  async function copyUrl(): Promise<void> {
    const result = await copy(link.url);
    if (!result.ok) offerManualCopy(link.url);
  }

  return (
    <Button
      variant="outline"
      size="sm"
      aria-label={T.copyFor(label, link.meetingName)}
      onClick={() => void copyUrl()}
      className="w-28"
    >
      {label}
    </Button>
  );
}

export function LinkRow({
  link,
  zone,
  onEdit,
  onDeleted,
}: {
  link: LinkListItem;
  zone: string | null;
  onEdit: () => void;
  onDeleted: () => void;
}): React.ReactNode {
  const utils = trpc.useUtils();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function remove(): Promise<void> {
    setPending(true);
    setFailure(null);
    const result = await settleAction(() => deleteLinkAction({ id: link.id }, readCsrfToken()));
    if (!result.ok) {
      setPending(false);
      setFailure(actionFailureMessage(LINK_DELETE_COPY, result.error));
      return;
    }
    onDeleted();
    await utils.scheduling.links.invalidate();
    setPending(false);
  }

  return (
    <li aria-busy={pending} className="space-y-1 px-5 py-3 aria-busy:opacity-50">
      <div className="grid grid-cols-[minmax(0,5fr)_4rem_minmax(0,6fr)_7rem_9.5rem] items-center gap-4 text-sm">
        <span className="font-medium text-pretty [overflow-wrap:anywhere]">{link.meetingName}</span>
        <span className="text-muted-foreground tabular-nums">
          {T.duration(link.durationMinutes)}
        </span>
        <span className="flex flex-wrap items-center gap-2 text-muted-foreground">
          <Availability link={link} zone={zone} />
        </span>
        <span className="text-muted-foreground">{T.video[link.videoMode]}</span>
        <div className="flex items-center justify-end gap-1">
          {canStillBeBooked(link) && <CopyButton link={link} />}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                disabled={pending}
                aria-label={T.menu(link.meetingName)}
                className="w-8 px-0"
              >
                <MoreHorizontal className="size-4" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onEdit}>{T.edit}</DropdownMenuItem>
              <DropdownMenuItem asChild className={BLOCK_CLASS}>
                <a href={link.url} target="_blank" rel="noreferrer">
                  {T.preview}
                </a>
              </DropdownMenuItem>
              <DropdownMenuItem className="text-destructive" onSelect={() => setConfirming(true)}>
                {T.delete}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {failure !== null && (
        <p role="alert" className="text-sm text-destructive">
          {failure}
        </p>
      )}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={CONFIRM.title}
        description={CONFIRM.body}
        confirmLabel={T.delete}
        destructive
        onConfirm={() => void remove()}
      />
    </li>
  );
}
