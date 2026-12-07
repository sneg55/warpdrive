"use client";
import { useId, useState } from "react";
import { EMAIL_SYNC_STRINGS } from "@/app/(app)/settings/email-sync/strings";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import {
  TEAM_MAILBOX_BACKFILL_CHOICES,
  TEAM_MAILBOX_DEFAULT_BACKFILL,
} from "@/constants/teamMailbox";
import { AgenticConnectDialog } from "./AgenticConnectDialog";
import { ImapConnectDialog } from "./ImapConnectDialog";
import { TeamMailboxSettingsCard } from "./TeamMailboxSettingsCard";
import type { TeamMailboxSettings as MailboxSettings } from "./teamMailboxAdmin";
import { redirectToTeamMailboxConsent } from "./teamMailboxConsentRedirect";

export function TeamMailboxSettings({
  mailboxes,
  users,
  agenticEnabled = false,
  imapEnabled = false,
  googleConfigured = true,
}: {
  mailboxes: MailboxSettings[];
  users: { id: string; name: string }[];
  agenticEnabled?: boolean;
  imapEnabled?: boolean;
  googleConfigured?: boolean;
}): React.ReactNode {
  const [backfill, setBackfill] = useState(String(TEAM_MAILBOX_DEFAULT_BACKFILL));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [agenticOpen, setAgenticOpen] = useState(false);
  const [imapOpen, setImapOpen] = useState(false);
  const historyLabelId = useId();
  async function connect(): Promise<void> {
    setPending(true);
    try {
      setError(await redirectToTeamMailboxConsent({ backfillDays: Number(backfill) }));
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        {googleConfigured && (
          <div
            role="group"
            aria-label="Google Workspace"
            className="space-y-2 rounded-lg border p-3"
          >
            <p className="text-sm font-medium">Google Workspace</p>
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1 text-sm">
                <span id={historyLabelId}>Import history</span>
                <Select
                  ariaLabel="Import history"
                  ariaLabelledBy={historyLabelId}
                  value={backfill}
                  onChange={setBackfill}
                  options={TEAM_MAILBOX_BACKFILL_CHOICES.map((value) => ({
                    value: String(value),
                    label: `${value} days`,
                  }))}
                />
              </div>
              <Button disabled={pending} onClick={() => void connect()}>
                Connect Google mailbox
              </Button>
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {agenticEnabled && (
            <Button variant="outline" onClick={() => setAgenticOpen(true)}>
              Connect agentic inbox
            </Button>
          )}
          {imapEnabled && (
            <Button variant="outline" onClick={() => setImapOpen(true)}>
              Connect IMAP mailbox
            </Button>
          )}
        </div>
      </div>
      {!googleConfigured && (
        <p className="text-sm text-muted-foreground">{EMAIL_SYNC_STRINGS.gmailNotConfigured}</p>
      )}
      <p className="text-sm text-muted-foreground">
        Imported conversations start read. Unanswered conversations keep their original reply
        status.
      </p>
      {error !== null && <p role="alert">{error}</p>}
      {mailboxes.map((mailbox) => (
        <TeamMailboxSettingsCard
          key={mailbox.id}
          mailbox={mailbox}
          users={users}
          agenticEnabled={agenticEnabled}
          imapEnabled={imapEnabled}
          googleConfigured={googleConfigured}
        />
      ))}
      {agenticEnabled && (
        <AgenticConnectDialog
          open={agenticOpen}
          onOpenChange={setAgenticOpen}
          reconnectTarget={null}
        />
      )}
      {imapEnabled && (
        <ImapConnectDialog
          open={imapOpen}
          onOpenChange={setImapOpen}
          kind="team"
          reconnectTarget={null}
        />
      )}
    </div>
  );
}
