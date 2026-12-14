"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import Link from "next/link";
import type React from "react";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/Collapsible";
import { formatTimelineEmailDate } from "@/features/email/inboxDate";
import { MASK_CLASS } from "@/features/observability/replayMasking";
import { trpc } from "@/lib/trpc-client";
import { useMountedViewerZone } from "@/lib/useMountedViewerZone";
import { cn } from "@/lib/utils";
import type { DealXConversation } from "../dealTypes";
import { DEAL_X_STRINGS, X_DM_STRINGS } from "../strings";
import { XMessageList } from "./XMessageList";
import { xConversationHref } from "./xRoutes";

interface DealXConversationCardProps {
  conversation: DealXConversation;
  dealId: string;
}

function heading(c: DealXConversation): string {
  if (c.participantName !== null && c.participantName !== "") return c.participantName;
  return c.participantUsername === null
    ? X_DM_STRINGS.unknownParticipant
    : `@${c.participantUsername}`;
}

function Messages({ dealId, conversationId }: { dealId: string; conversationId: string }) {
  const query = trpc.xDms.dealMessages.useQuery({ dealId, conversationId });
  if (query.isLoading)
    return <p className="text-xs text-muted-foreground">{X_DM_STRINGS.loading}</p>;
  if (query.isError)
    return (
      <div className="flex items-center gap-2">
        <p role="alert" className="text-xs text-destructive">
          {DEAL_X_STRINGS.loadFailed}
        </p>
        <button
          type="button"
          onClick={() => void query.refetch()}
          className="rounded px-2 py-0.5 text-xs text-muted-foreground hover:bg-accent"
        >
          {DEAL_X_STRINGS.retry}
        </button>
      </div>
    );
  if (query.data === undefined) return null;
  return (
    <div className={MASK_CLASS}>
      <XMessageList messages={query.data.messages} encrypted={query.data.encrypted} />
    </div>
  );
}

function MetaLine({ conversation }: { conversation: DealXConversation }): React.ReactNode {
  const zone = useMountedViewerZone();
  return (
    <p className="mt-0.5 truncate text-xs text-muted-foreground">
      <span className="tabular-nums">
        {zone === null ? "" : formatTimelineEmailDate(conversation.lastMessageAt, zone)}
      </span>
      {" · "}
      <span>{DEAL_X_STRINGS.viaAccount(conversation.accountUsername)}</span>
      {" · "}
      <span>{DEAL_X_STRINGS.messageCount(conversation.messageCount)}</span>
      {conversation.isMember && (
        <>
          {" · "}
          <Link
            href={xConversationHref(
              conversation.accountId,
              conversation.id,
              conversation.archived ? "archived" : "inbox",
            )}
            className="font-medium text-foreground underline-offset-2 hover:underline"
          >
            {DEAL_X_STRINGS.openInInbox}
          </Link>
        </>
      )}
    </p>
  );
}

export function DealXConversationCard({
  conversation,
  dealId,
}: DealXConversationCardProps): React.ReactNode {
  const [expanded, setExpanded] = useState(false);
  const showHandle =
    conversation.participantName !== null && conversation.participantUsername !== null;
  return (
    <Collapsible open={expanded} onOpenChange={setExpanded} asChild>
      <article className="rounded-md border border-border bg-card">
        <div className="flex items-start justify-between gap-2 p-3">
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <h3 className={cn("truncate text-sm font-semibold text-foreground", MASK_CLASS)}>
                {heading(conversation)}
              </h3>
              {showHandle && (
                <span className={cn("truncate text-xs text-muted-foreground", MASK_CLASS)}>
                  @{conversation.participantUsername}
                </span>
              )}
              {conversation.encrypted && (
                <Badge variant="secondary">{X_DM_STRINGS.encryptedMarker}</Badge>
              )}
            </div>
            <MetaLine conversation={conversation} />
            {!expanded && conversation.snippet !== null && (
              <p className={cn("mt-1 truncate text-xs text-muted-foreground", MASK_CLASS)}>
                {conversation.snippet}
              </p>
            )}
          </div>
          <CollapsibleTrigger
            aria-label={expanded ? DEAL_X_STRINGS.hideMessages : DEAL_X_STRINGS.showMessages}
            className="shrink-0 rounded p-1 text-muted-foreground transition-transform hover:bg-accent active:scale-[0.96]"
          >
            {expanded ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </CollapsibleTrigger>
        </div>
        <CollapsibleContent className="border-t border-border p-3">
          <Messages dealId={dealId} conversationId={conversation.id} />
        </CollapsibleContent>
      </article>
    </Collapsible>
  );
}
