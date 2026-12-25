"use client";
import Link from "next/link";
import type React from "react";
import { useId } from "react";
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/Skeleton";
import { SCHEDULING_PAGE_PATH } from "@/constants/scheduling";
import { trpc } from "@/lib/trpc-client";
import type { CalendarStatus } from "../calendarReads";
import type { LinkListItem } from "../linkSummary";
import { lostAccount } from "./ConnectCard";
import { canStillBeBooked } from "./linkAvailability";
import { SCHEDULER_STRINGS } from "./strings";

const T = SCHEDULER_STRINGS.share;
const ALWAYS_FRESH = { staleTime: 0 };

export type ChosenLink = Pick<LinkListItem, "id" | "meetingName">;

function LinkItem({
  link,
  onChoose,
}: {
  link: LinkListItem;
  onChoose: (link: ChosenLink) => void;
}): React.ReactNode {
  return (
    <DropdownMenuItem redactLabel className="justify-between gap-6" onSelect={() => onChoose(link)}>
      <span className="min-w-0 truncate">{link.meetingName}</span>
      <span className="shrink-0 text-muted-foreground tabular-nums">
        {SCHEDULER_STRINGS.row.duration(link.durationMinutes)}
      </span>
    </DropdownMenuItem>
  );
}

function Links({
  links,
  onChoose,
}: {
  links: LinkListItem[];
  onChoose: (link: ChosenLink) => void;
}): React.ReactNode {
  const headingId = useId();
  const general = links.filter((link) => link.kind === "general");
  const specific = links.filter((link) => link.kind === "specific" && canStillBeBooked(link));
  if (general.length + specific.length === 0) {
    return <p className="px-2 py-1.5 text-sm text-muted-foreground">{T.empty}</p>;
  }
  const item = (link: LinkListItem) => <LinkItem key={link.id} link={link} onChoose={onChoose} />;
  return (
    <>
      {general.map(item)}
      {specific.length > 0 && (
        <DropdownMenuGroup aria-labelledby={headingId}>
          <DropdownMenuLabel id={headingId} className="text-xs font-medium text-muted-foreground">
            {SCHEDULER_STRINGS.sections.specific}
          </DropdownMenuLabel>
          {specific.map(item)}
        </DropdownMenuGroup>
      )}
    </>
  );
}

function needsConnecting(status: CalendarStatus | undefined): boolean {
  return status !== undefined && (status.state !== "ready" || lostAccount(status.problem));
}

export function ShareLinkItems({
  onChoose,
  onOfferTimes,
}: {
  onChoose: (link: ChosenLink) => void;
  onOfferTimes: () => void;
}): React.ReactNode {
  const links = trpc.scheduling.links.useQuery(undefined, ALWAYS_FRESH);
  const connection = trpc.scheduling.connection.useQuery(undefined, ALWAYS_FRESH);
  const failed = links.data === undefined && links.isError;
  const loading =
    !failed && (links.data === undefined || (connection.data === undefined && !connection.isError));

  return (
    <>
      {loading && (
        <div role="status" className="space-y-2 px-2 py-1.5">
          <span className="sr-only">{T.loading}</span>
          <Skeleton className="h-4 w-full" />
        </div>
      )}
      {failed && (
        <>
          <p role="alert" className="px-2 py-1.5 text-sm text-destructive">
            {T.loadFailed}
          </p>
          <DropdownMenuItem
            onSelect={(event) => {
              event.preventDefault();
              void links.refetch();
            }}
          >
            {SCHEDULER_STRINGS.tryAgain}
          </DropdownMenuItem>
        </>
      )}
      {!loading && links.data !== undefined && <Links links={links.data} onChoose={onChoose} />}
      <DropdownMenuSeparator />
      {needsConnecting(connection.data) ? (
        <>
          <p className="px-2 py-1.5 text-xs text-muted-foreground text-pretty">
            {SCHEDULER_STRINGS.connection.linksPaused}
          </p>
          <DropdownMenuItem asChild>
            <Link href={SCHEDULING_PAGE_PATH}>{SCHEDULER_STRINGS.connection.connect}</Link>
          </DropdownMenuItem>
        </>
      ) : (
        <DropdownMenuItem disabled={loading} onSelect={onOfferTimes}>
          {T.offerTimes}
        </DropdownMenuItem>
      )}
      <DropdownMenuItem asChild>
        <Link href={SCHEDULING_PAGE_PATH}>{T.manage}</Link>
      </DropdownMenuItem>
    </>
  );
}
