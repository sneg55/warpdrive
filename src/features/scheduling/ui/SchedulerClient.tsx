"use client";
import type React from "react";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { LINK_KIND } from "@/constants/scheduling";
import { trpc } from "@/lib/trpc-client";
import { useViewerZone } from "@/lib/useViewerZone";
import type { CalendarStatus } from "../calendarReads";
import type { LinkListItem } from "../linkSummary";
import { ConnectCard, lostAccount, ProblemBanner } from "./ConnectCard";
import { LinkEditorDialog, type LinkEditorMode } from "./LinkEditorDialog";
import { LinkRow } from "./LinkRow";
import type { LinkKind } from "./linkDraft";
import { NewLinkMenu } from "./NewLinkMenu";
import { Notice } from "./Notice";
import { ReturnedNotice, useReturnedStatus } from "./ReturnedNotice";
import { SCHEDULER_STRINGS } from "./strings";
import { UnsentBanner } from "./UnsentBanner";

const T = SCHEDULER_STRINGS;
const ALWAYS_FRESH = { staleTime: 0 };

function TryAgain({ onClick }: { onClick: () => void }): React.ReactNode {
  return (
    <Button variant="outline" size="sm" onClick={onClick}>
      {T.tryAgain}
    </Button>
  );
}

function Connection({
  status,
  failed,
  reasonId,
  onTryAgain,
}: {
  status: CalendarStatus | undefined;
  failed: boolean;
  reasonId: string;
  onTryAgain: () => void;
}): React.ReactNode {
  if (status === undefined) {
    if (!failed) return null;
    return (
      <Notice tone="error" role="alert" id={reasonId} action={<TryAgain onClick={onTryAgain} />}>
        <p>{T.connection.checkFailed}</p>
      </Notice>
    );
  }
  if (status.state !== "ready") return <ConnectCard status={status} id={reasonId} />;
  if (status.problem === null) return null;
  return <ProblemBanner problem={status.problem} id={reasonId} />;
}

function LinkSection({
  kind,
  links,
  zone,
  onEdit,
  onDeleted,
}: {
  kind: LinkKind;
  links: LinkListItem[];
  zone: string | null;
  onEdit: (id: string) => void;
  onDeleted: () => void;
}): React.ReactNode {
  const headingId = useId();
  const shown = links.filter((link) => link.kind === kind);
  if (shown.length === 0) return null;
  return (
    <section className="space-y-2">
      <h2 id={headingId} className="text-sm font-semibold">
        {T.sections[kind]}
      </h2>
      <ul
        aria-labelledby={headingId}
        className="divide-y overflow-hidden rounded-lg border bg-card shadow-sm"
      >
        {shown.map((link) => (
          <LinkRow
            key={link.id}
            link={link}
            zone={zone}
            onEdit={() => onEdit(link.id)}
            onDeleted={onDeleted}
          />
        ))}
      </ul>
    </section>
  );
}

export function SchedulerClient({
  initialLinks,
  initialUnsent,
  returned,
}: {
  initialLinks: LinkListItem[];
  initialUnsent: { count: number };
  returned: string | null;
}): React.ReactNode {
  const zone = useViewerZone();
  const reasonId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const [editor, setEditor] = useState<LinkEditorMode | null>(null);
  const returnedStatus = useReturnedStatus(returned);
  const linksQ = trpc.scheduling.links.useQuery(undefined, {
    ...ALWAYS_FRESH,
    initialData: initialLinks,
  });
  const unsentQ = trpc.scheduling.unsent.useQuery(undefined, {
    ...ALWAYS_FRESH,
    initialData: initialUnsent,
  });
  const connectionQ = trpc.scheduling.connection.useQuery(undefined, ALWAYS_FRESH);

  const links = linksQ.data;
  const status = connectionQ.data;
  const checking = status === undefined && !connectionQ.isError;
  const canCreate = status?.state === "ready" && !lostAccount(status.problem);
  const connected = canCreate && status.problem === null;
  const empty = links.length === 0 && (canCreate || checking);

  function focusLinks(): void {
    listRef.current?.focus();
  }

  const newLink = (
    <NewLinkMenu
      disabled={!canCreate}
      reasonId={reasonId}
      onChoose={(kind) => setEditor({ type: "create", kind })}
    />
  );

  return (
    <div className="max-w-5xl space-y-4">
      <div className="flex min-h-8 items-center justify-between gap-4">
        <p id={checking ? reasonId : undefined} className="text-sm text-muted-foreground">
          {checking && T.connection.checking}
          {connected && T.connection.ready}
        </p>
        {!empty && newLink}
      </div>
      <ReturnedNotice status={returnedStatus} connection={status} />
      <Connection
        status={status}
        failed={connectionQ.isError}
        reasonId={reasonId}
        onTryAgain={() => void connectionQ.refetch()}
      />
      {unsentQ.data.count > 0 && <UnsentBanner count={unsentQ.data.count} onSent={focusLinks} />}
      {linksQ.isError && (
        <Notice
          tone="error"
          role="alert"
          action={<TryAgain onClick={() => void linksQ.refetch()} />}
        >
          <p>{T.linksFailed}</p>
        </Notice>
      )}
      <div ref={listRef} tabIndex={-1} className="space-y-6 outline-none">
        {empty && (
          <div className="flex flex-col items-center gap-4 rounded-lg border bg-card px-6 py-14 text-center">
            <p className="max-w-md text-sm text-balance text-muted-foreground">{T.empty}</p>
            {newLink}
          </div>
        )}
        {LINK_KIND.map((kind) => (
          <LinkSection
            key={kind}
            kind={kind}
            links={links}
            zone={zone}
            onEdit={(id) => setEditor({ type: "edit", id })}
            onDeleted={focusLinks}
          />
        ))}
      </div>
      {editor !== null && (
        <LinkEditorDialog mode={editor} onClose={() => setEditor(null)} onSaved={() => {}} />
      )}
    </div>
  );
}
