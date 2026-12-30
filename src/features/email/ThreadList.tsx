"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useRowSelection } from "@/components/data-table/useRowSelection";
import { ThreadRowsSkeleton } from "@/components/shell/skeletons";
import { EmptyState } from "@/components/ui/EmptyState";
import { STRINGS } from "@/constants/strings";
import { trpc } from "@/lib/trpc-client";
import { useMountedViewerZone } from "@/lib/useMountedViewerZone";
import { zonedYear } from "@/lib/zonedDay";
import type { ActionResult } from "@/types/actionResult";
import { readCsrfToken } from "@/utils/csrfCookie";
import type { InboxFilter, InboxThread } from "./emailReads";
import { archiveThreadAction, unarchiveThreadAction } from "./folderActions";
import { InboxEmptyNotice } from "./InboxEmptyNotice";
import { inboxEmptyState } from "./inboxZero";
import type { MailboxSyncPhase } from "./mailboxSyncPhase";
import { markThreadReadAction, markThreadUnreadAction } from "./readActions";
import { ThreadListToolbar } from "./ThreadListToolbar";
import { type ThreadFolder, ThreadRow } from "./ThreadRow";
import { ThreadSelectionControls } from "./ThreadSelectionControls";
import {
  filterByAttributes,
  NO_ATTRIBUTE_FILTER,
  withoutDeletedLabel,
} from "./threadAttributeFilter";
import { BULK_ACTION_ERROR, runBulk } from "./threadBulkActions";
import { useFolderRefresh } from "./useFolderRefresh";
import { useThreadFeed } from "./useThreadFeed";

interface ThreadListProps {
  mailbox?: string;
  folder: ThreadFolder;
  activeThreadId?: string;
  selectHref?: (threadId: string) => string;
  onSelect?: (threadId: string) => void;
  threads?: InboxThread[];
  threadsPending?: boolean;
  quickFilter?: InboxFilter;
  onQuickFilterChange?: (next: InboxFilter) => void;
  mailboxConnected?: boolean;
  syncPhase?: MailboxSyncPhase;
  onRefresh?: () => Promise<unknown>;
}

export function ThreadList({
  folder,
  mailbox,
  activeThreadId,
  selectHref = (id) =>
    `/inbox/${id}?folder=${folder}${mailbox === undefined ? "" : `&mailbox=${mailbox}`}`,
  onSelect,
  threads: providedThreads,
  threadsPending = false,
  quickFilter,
  onQuickFilterChange,
  mailboxConnected = false,
  syncPhase = "ready",
  onRefresh,
}: ThreadListProps): React.ReactNode {
  const router = useRouter();
  const utils = trpc.useUtils();
  const [localFilter, setLocalFilter] = useState<InboxFilter>("all");
  const filter = quickFilter ?? localFilter;
  const setFilter = onQuickFilterChange ?? setLocalFilter;
  const [chosenFilter, setAttrFilter] = useState(NO_ATTRIBUTE_FILTER);
  const attrFilter = withoutDeletedLabel(chosenFilter, trpc.mailLabels.list.useQuery().data);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const feed = useThreadFeed(folder, filter, mailbox);
  const sourceThreads = providedThreads ?? feed.threads;
  const threads =
    folder === "inbox" ? filterByAttributes(sourceThreads, attrFilter) : sourceThreads;
  const selection = useRowSelection();
  const zone = useMountedViewerZone();
  const currentYear = zone === null ? undefined : zonedYear(new Date(), zone);
  const pending = providedThreads !== undefined ? threadsPending : feed.pending;
  const showSkeleton = pending && threads.length === 0;
  const emptyState = inboxEmptyState({
    folder,
    quickFilter: filter,
    attrFilter,
    searching: providedThreads !== undefined,
    mailboxConnected,
    pending,
    failed: providedThreads === undefined && feed.failed,
    threadCount: threads.length,
    syncPhase,
  });
  const folderRefresh = useFolderRefresh(folder, onRefresh);

  function afterArchive(): Promise<unknown> {
    return Promise.all([
      utils.email.inbox.list.invalidate(),
      utils.email.folders.archive.invalidate(),
      utils.email.thread.get.invalidate(),
    ]);
  }

  function afterReadChange(): void {
    void utils.email.inbox.unreadCount.invalidate();
  }

  function afterVisibilityChange(): void {
    void utils.email.inbox.list.invalidate();
    void utils.email.folders.sent.invalidate();
    void utils.email.folders.archive.invalidate();
    void utils.email.search.invalidate();
  }

  async function applyBulk(
    action: (threadId: string) => Promise<ActionResult<{ threadId: string }>>,
    onSettled: () => void,
  ): Promise<void> {
    const ids = [...selection.selected];
    if (ids.length === 0) return;
    setBulkBusy(true);
    try {
      const failed = await runBulk(ids, action);
      selection.clear();
      for (const id of failed) selection.toggle(id);
      setBulkError(failed.length > 0 ? BULK_ACTION_ERROR : null);
      onSettled();
    } finally {
      setBulkBusy(false);
    }
  }

  function bulkArchive(): void {
    const op = folder === "archive" ? unarchiveThreadAction : archiveThreadAction;
    void applyBulk(
      (threadId) => op(readCsrfToken(), { threadId }),
      () => void afterArchive(),
    );
  }

  function bulkMarkRead(): void {
    void applyBulk(
      (threadId) => markThreadReadAction(readCsrfToken(), { threadId }),
      afterReadChange,
    );
  }

  function bulkMarkUnread(): void {
    void applyBulk(
      (threadId) => markThreadUnreadAction(readCsrfToken(), { threadId }),
      afterReadChange,
    );
  }

  const visibleIds = threads.map((t) => t.id);

  return (
    <div className="flex flex-col h-full">
      <ThreadListToolbar
        folder={folder}
        filter={filter}
        onFilterChange={setFilter}
        attrFilter={attrFilter}
        onAttrFilterChange={setAttrFilter}
        onRefresh={folderRefresh.refresh}
        refreshing={folderRefresh.refreshing}
      />

      <ThreadSelectionControls
        folder={folder}
        selection={selection}
        visibleIds={visibleIds}
        showSkeleton={showSkeleton}
        count={threads.length}
        bulkBusy={bulkBusy}
        bulkArchive={bulkArchive}
        bulkMarkRead={bulkMarkRead}
        bulkMarkUnread={bulkMarkUnread}
      />

      {bulkError !== null && (
        <p role="alert" className="border-b px-3 py-1.5 text-xs text-destructive">
          {bulkError}
        </p>
      )}

      <ul className="flex-1 divide-y overflow-y-auto">
        {showSkeleton && <ThreadRowsSkeleton />}
        {emptyState !== "none" && (
          <li>
            <InboxEmptyNotice state={emptyState} />
          </li>
        )}
        {emptyState === "none" && !pending && threads.length === 0 && (
          <li>
            <EmptyState title={STRINGS.inbox.noThreads} />
          </li>
        )}
        {threads.map((thread) => (
          <ThreadRow
            key={thread.id}
            thread={thread}
            folder={folder}
            active={activeThreadId === thread.id}
            selected={selection.isSelected(thread.id)}
            onToggleSelected={selection.toggle}
            onOpen={(id) => (onSelect !== undefined ? onSelect(id) : router.push(selectHref(id)))}
            onArchiveDone={afterArchive}
            onVisibilityChanged={afterVisibilityChange}
            zone={zone}
            currentYear={currentYear}
          />
        ))}
        {feed.hasMore && (
          <li className="p-2">
            <button
              type="button"
              onClick={feed.loadMore}
              disabled={feed.loadingMore}
              className="w-full rounded-md border px-3 py-1.5 text-sm font-medium text-muted-foreground transition-[background-color,opacity,scale] duration-150 ease-out hover:bg-accent active:not-disabled:scale-[0.96] disabled:opacity-60 motion-reduce:transition-[background-color,opacity]"
            >
              {feed.loadingMore ? STRINGS.inbox.loadingMore : STRINGS.inbox.loadMore}
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}
