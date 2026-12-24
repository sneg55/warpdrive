"use client";

import { useState } from "react";
import { Select, type SelectOption } from "@/components/ui/Select";
import { MAIL_FOLLOW_UP_STATUS } from "@/constants/email";
import { ERROR_IDS } from "@/constants/errorIds";
import { STRINGS } from "@/constants/strings";
import { settleAction } from "@/lib/actionFailure";
import { trpc } from "@/lib/trpc-client";
import { readCsrfToken } from "@/utils/csrfCookie";
import { MailLabelPicker } from "./MailLabelPicker";
import { ThreadLabelChips } from "./ThreadLabelChips";
import { setFollowUpStatusAction, setThreadLabelAction } from "./threadAttributesActions";

interface ThreadFollowUpControlsProps {
  threadId: string;
  followUpStatus: string | null;
  labels: string[];
  onChanged: () => void;
}

const STATUS_OPTIONS: SelectOption[] = MAIL_FOLLOW_UP_STATUS.map((s) => ({
  value: s,
  label: STRINGS.inbox.followUpStatusNames[s],
}));

export function ThreadFollowUpControls({
  threadId,
  followUpStatus,
  labels,
  onChanged,
}: ThreadFollowUpControlsProps): React.ReactNode {
  const [error, setError] = useState<string | null>(null);
  const utils = trpc.useUtils();

  async function handleStatusChange(status: string): Promise<void> {
    const res = await setFollowUpStatusAction(readCsrfToken(), { threadId, status });
    if (!res.ok) {
      setError(STRINGS.inbox.errorSetFollowUpStatus);
      return;
    }
    setError(null);
    onChanged();
  }

  async function handleLabelToggle(key: string, applied: boolean): Promise<void> {
    const res = await settleAction(() =>
      setThreadLabelAction(readCsrfToken(), { threadId, key, applied }),
    );
    if (!res.ok && res.error.id === ERROR_IDS.GMAIL_MAIL_LABEL_UNKNOWN) {
      setError(STRINGS.inbox.errorLabelGone);
      void utils.mailLabels.list.invalidate();
      onChanged();
      return;
    }
    if (!res.ok) {
      setError(STRINGS.inbox.errorSetLabels);
      return;
    }
    setError(null);
    onChanged();
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="w-36">
        <Select
          ariaLabel={STRINGS.inbox.followUpStatusLabel}
          value={followUpStatus ?? "none"}
          onChange={(v) => void handleStatusChange(v)}
          options={STATUS_OPTIONS}
        />
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <ThreadLabelChips labels={labels} />
        <MailLabelPicker
          value={labels}
          onToggle={(key, applied) => void handleLabelToggle(key, applied)}
        />
      </div>
      {error !== null && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
