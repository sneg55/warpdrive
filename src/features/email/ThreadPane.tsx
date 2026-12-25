"use client";

import { useEffect, useRef, useState } from "react";
import { STRINGS } from "@/constants/strings";
import { type RouterOutputs, trpc } from "@/lib/trpc-client";
import { readCsrfToken } from "@/utils/csrfCookie";
import { InboxReaderSidebar } from "./InboxReaderSidebar";
import { invalidateRecordTimelines } from "./invalidateRecordTimelines";
import { primaryCounterparty } from "./primaryCounterparty";
import { ReaderActions } from "./ReaderActions";
import { ReaderMessageCard } from "./ReaderMessageCard";
import { ReaderTopBar } from "./ReaderTopBar";
import { markThreadReadAction, markThreadUnreadAction } from "./readActions";
import { ThreadFollowUpControls } from "./ThreadFollowUpControls";
import { ThreadPrivacyToggle } from "./ThreadPrivacyToggle";

interface ThreadPaneProps {
  threadId: string;
  trackingBadge: { kind: "open" | "click" } | null;
  initialThread?: RouterOutputs["email"]["thread"]["get"];
}

export function ThreadPane({
  threadId,
  trackingBadge,
  initialThread,
}: ThreadPaneProps): React.ReactNode {
  const [allowRemote, setAllowRemote] = useState(false);
  const { data, refetch } = trpc.email.thread.get.useQuery(
    { threadId, allowRemote },
    { initialData: allowRemote === false ? initialThread : undefined },
  );
  const utils = trpc.useUtils();
  const markedReadForThreadId = useRef<string | null>(null);
  const [markUnreadError, setMarkUnreadError] = useState<string | null>(null);

  useEffect(() => {
    if (data === undefined) return;
    if (markedReadForThreadId.current === threadId) return;
    markedReadForThreadId.current = threadId;
    void markThreadReadAction(readCsrfToken(), { threadId }).then((res) => {
      if (res.ok) {
        void utils.email.inbox.list.invalidate();
        void utils.email.inbox.unreadCount.invalidate();
      }
    });
  }, [data, threadId, utils]);

  function handleThreadChanged(): void {
    invalidateRecordTimelines(utils);
    void refetch();
  }

  async function handleMarkUnread(): Promise<void> {
    const res = await markThreadUnreadAction(readCsrfToken(), { threadId });
    if (!res.ok) {
      setMarkUnreadError(STRINGS.inbox.errorMarkUnread);
      return;
    }
    setMarkUnreadError(null);
    void utils.email.inbox.list.invalidate();
    void utils.email.inbox.unreadCount.invalidate();
  }

  if (data === undefined) {
    return <div className="p-4 text-sm text-muted-foreground">Loading...</div>;
  }

  const { messages, accountId, canCompose, ownerEmail, personName, dealTitle } = data;
  const inboxThread = data.thread;
  const latestMessage = messages[0];
  const participants = [...new Set(messages.map((m) => m.fromEmail).filter((e) => e !== ""))];
  const counterparty = primaryCounterparty(messages, ownerEmail);
  const primaryEmail = counterparty?.email ?? null;
  const primaryName = counterparty?.name ?? null;

  return (
    <div className="flex flex-col h-full">
      <ReaderTopBar
        threadId={inboxThread.id}
        canManage={canCompose}
        archived={data.archived}
        canTrash={data.canTrash}
      />
      <header className="px-4 py-3 border-b border-border">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-base font-semibold text-foreground text-balance">
            {inboxThread.subject ?? "(no subject)"}
          </h1>
          <div className="flex shrink-0 items-center gap-2">
            {markUnreadError !== null && (
              <p className="text-xs text-destructive">{markUnreadError}</p>
            )}
            {canCompose && (
              <ThreadPrivacyToggle
                threadId={inboxThread.id}
                visibility={inboxThread.visibility}
                onChanged={() => void refetch()}
              />
            )}
            <button
              type="button"
              onClick={() => void handleMarkUnread()}
              className="shrink-0 rounded-md px-2 py-1 text-xs text-muted-foreground transition-transform hover:bg-accent active:scale-[0.96]"
            >
              {STRINGS.inbox.markAsUnread}
            </button>
          </div>
        </div>
        <div className="flex items-center gap-2 mt-1 flex-wrap">
          {inboxThread.personId !== null && (
            <a
              href={`/contacts/people/${inboxThread.personId}`}
              className="inline-block max-w-[12rem] truncate px-2 py-0.5 rounded-full bg-accent text-accent-foreground text-xs hover:underline"
            >
              {personName ?? STRINGS.inbox.linkedPersonFallback}
            </a>
          )}
          {inboxThread.dealId !== null && (
            <a
              href={`/deals/${inboxThread.dealId}`}
              className="inline-block max-w-[12rem] truncate px-2 py-0.5 rounded-full bg-accent text-accent-foreground text-xs hover:underline"
            >
              {dealTitle ?? STRINGS.inbox.linkedDealFallback}
            </a>
          )}
          {trackingBadge !== null && (
            <span className="inline-block px-2 py-0.5 rounded-full bg-muted text-muted-foreground text-xs">
              {trackingBadge.kind === "open" ? "Opened" : "Clicked"}
            </span>
          )}
        </div>
        {canCompose && (
          <div className="mt-2">
            <ThreadFollowUpControls
              threadId={inboxThread.id}
              followUpStatus={inboxThread.followUpStatus}
              labels={inboxThread.labels}
              onChanged={() => void refetch()}
            />
          </div>
        )}
      </header>

      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <div data-reader-scroll className="flex-1 overflow-y-auto">
            <div
              data-reader-column
              className="mx-auto flex w-full max-w-[640px] flex-col gap-3 p-4"
            >
              {messages.map((msg) => (
                <ReaderMessageCard
                  key={msg.providerMessageId}
                  message={msg}
                  allowRemote={allowRemote}
                  onShowRemote={() => setAllowRemote(true)}
                />
              ))}

              {canCompose && latestMessage !== undefined && (
                <ReaderActions
                  message={latestMessage}
                  selfEmail={ownerEmail}
                  accountId={accountId}
                  threadId={threadId}
                  onSent={handleThreadChanged}
                  shareTarget={{ dealId: inboxThread.dealId, personId: inboxThread.personId }}
                />
              )}
            </div>
          </div>
        </div>

        <InboxReaderSidebar
          participants={participants}
          threadId={inboxThread.id}
          personId={inboxThread.personId}
          personName={personName}
          dealId={inboxThread.dealId}
          dealTitle={dealTitle}
          subject={inboxThread.subject}
          primaryEmail={primaryEmail}
          primaryName={primaryName}
          canCompose={canCompose}
          onLinked={handleThreadChanged}
        />
      </div>
    </div>
  );
}
