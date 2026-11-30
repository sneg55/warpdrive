import type React from "react";
import { PILL_TAB, Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { HistoryFeed } from "@/features/deal-workspace/HistoryFeed";
import { historyTabLabel } from "@/features/deal-workspace/historyTabCounts";
import type { HistoryItem } from "@/features/deal-workspace/historyTimeline";
import type { DraftSummary } from "@/features/email/draftRepo";
import type { EmailCardScope } from "@/features/email/EmailTimelineCard";
import { FileAttachments } from "@/features/files/FileAttachments";
import { DEAL_X_STRINGS } from "@/features/x-dms/strings";

export type HistoryTab = "all" | "activities" | "notes" | "email" | "x" | "files" | "changelog";

const TAB_LABELS: Record<HistoryTab, string> = {
  all: "All",
  activities: "Activities",
  notes: "Notes",
  email: "Email",
  files: "Files",
  changelog: "Changelog",
  x: DEAL_X_STRINGS.tab,
};

const EMPTY_LABELS: Partial<Record<HistoryTab, string>> = {
  all: "No history yet.",
  activities: "No activities yet.",
  notes: "No notes yet.",
  changelog: "No changes recorded yet.",
  email: "No emails linked to this deal yet.",
  x: DEAL_X_STRINGS.empty,
};

const TABS: HistoryTab[] = ["all", "activities", "notes", "email", "files", "changelog"];
const TABS_WITH_X: HistoryTab[] = [
  "all",
  "activities",
  "notes",
  "email",
  "x",
  "files",
  "changelog",
];

interface HistoryTypeTabsProps {
  tab: HistoryTab;
  onTab: (t: HistoryTab) => void;
  counts: Partial<Record<HistoryTab, number>>;
  items: Record<HistoryTab, HistoryItem[]>;
  dealId: string;
  onActivityChanged?: () => void;
  onNoteChanged?: () => void;
  onEditActivity?: (activityId: string) => void;
  emailScope?: EmailCardScope;
  emailEmptyLabel?: string;
  onEmailChanged?: () => void;
  onResumeDraft?: (draft: DraftSummary) => void;
  onDraftChanged?: () => void;
  showXTab?: boolean;
  xEmptyLabel?: string;
}

export function HistoryTypeTabs({
  tab,
  onTab,
  counts,
  items,
  dealId,
  onActivityChanged,
  onNoteChanged,
  onEditActivity,
  emailScope,
  emailEmptyLabel,
  onEmailChanged,
  onResumeDraft,
  onDraftChanged,
  showXTab = false,
  xEmptyLabel,
}: HistoryTypeTabsProps): React.ReactNode {
  return (
    <Tabs value={tab} onValueChange={(v) => onTab(v as HistoryTab)}>
      <TabsList className="flex-wrap gap-1">
        {(showXTab ? TABS_WITH_X : TABS).map((t) => (
          <TabsTrigger key={t} value={t} className={PILL_TAB}>
            {historyTabLabel(TAB_LABELS[t], counts[t])}
          </TabsTrigger>
        ))}
      </TabsList>

      <div className="pt-4">
        {tab === "files" && <FileAttachments entityType="deal" entityId={dealId} readOnly />}
        {tab !== "files" && (
          <HistoryFeed
            items={items[tab]}
            emptyLabel={
              (tab === "email" ? emailEmptyLabel : undefined) ??
              (tab === "x" ? xEmptyLabel : undefined) ??
              EMPTY_LABELS[tab] ??
              "No history yet."
            }
            onActivityChanged={onActivityChanged}
            onNoteChanged={onNoteChanged}
            onEditActivity={onEditActivity}
            emailScope={emailScope}
            onEmailChanged={onEmailChanged}
            onResumeDraft={onResumeDraft}
            onDraftChanged={onDraftChanged}
          />
        )}
      </div>
    </Tabs>
  );
}
