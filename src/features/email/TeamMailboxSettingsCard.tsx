"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { EMAIL_SYNC_STRINGS } from "@/app/(app)/settings/email-sync/strings";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { MultiCombobox } from "@/components/ui/MultiCombobox";
import { EMAIL_PROVIDER_KIND } from "@/constants/email";
import { TEAM_MAILBOX_DEFAULT_BACKFILL } from "@/constants/teamMailbox";
import type { ClientError } from "@/types/actionResult";
import { readCsrfToken } from "@/utils/csrfCookie";
import { AgenticConnectDialog } from "./AgenticConnectDialog";
import { AgenticMailboxNotice } from "./AgenticMailboxNotice";
import { disconnectMailboxAction } from "./actions";
import { ImapConnectDialog } from "./ImapConnectDialog";
import { isSyncPausedError } from "./syncPausePredicate";
import { setTeamMailboxMembersAction, updateTeamMailboxAction } from "./teamMailboxActions";
import type { TeamMailboxSettings } from "./teamMailboxAdmin";
import { redirectToTeamMailboxConsent } from "./teamMailboxConsentRedirect";
import { teamMailboxErrorText } from "./teamMailboxErrorText";

export function TeamMailboxSettingsCard({
  mailbox,
  users,
  agenticEnabled,
  imapEnabled = false,
  googleConfigured = true,
}: {
  mailbox: TeamMailboxSettings;
  users: { id: string; name: string }[];
  agenticEnabled: boolean;
  imapEnabled?: boolean;
  googleConfigured?: boolean;
}): React.ReactNode {
  const router = useRouter();
  const [name, setName] = useState(mailbox.display_name);
  const [overdue, setOverdue] = useState(String(mailbox.overdue_after_hours));
  const [members, setMembers] = useState(mailbox.member_ids);
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [agenticDialog, setAgenticDialog] = useState(false);
  const [imapDialog, setImapDialog] = useState(false);
  const [error, setError] = useState<ClientError | null>(null);
  async function save(): Promise<void> {
    setPending(true);
    setError(null);
    try {
      const result = await updateTeamMailboxAction(
        { accountId: mailbox.id, displayName: name, overdueAfterHours: Number(overdue) },
        readCsrfToken(),
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const membership = await setTeamMailboxMembersAction(
        { accountId: mailbox.id, userIds: members },
        readCsrfToken(),
      );
      if (!membership.ok) setError(membership.error);
      else router.refresh();
    } finally {
      setPending(false);
    }
  }
  async function reconnect(): Promise<void> {
    setPending(true);
    setError(null);
    try {
      const failure = await redirectToTeamMailboxConsent({
        backfillDays: TEAM_MAILBOX_DEFAULT_BACKFILL,
        loginHint: mailbox.email_address,
        reconnectAccountId: mailbox.id,
      });
      setError(failure === null ? null : { id: failure });
    } finally {
      setPending(false);
    }
  }
  const disconnected = mailbox.status === "disconnected";
  const paused = isSyncPausedError(mailbox.last_error_id);
  const agentic = mailbox.provider === EMAIL_PROVIDER_KIND.agenticInbox;
  const imap = mailbox.provider === EMAIL_PROVIDER_KIND.imap;
  const folderRoles = imap ? mailbox.folder_roles : null;
  async function disconnect(): Promise<void> {
    setPending(true);
    try {
      const result = await disconnectMailboxAction(readCsrfToken(), { accountId: mailbox.id });
      if (!result.ok) setError(result.error);
      else router.refresh();
    } finally {
      setPending(false);
      setConfirm(false);
    }
  }
  return (
    <section className="space-y-4 rounded-lg border p-4" aria-label={mailbox.display_name}>
      <div>
        <h2 className="font-medium">{mailbox.email_address}</h2>
        <p className="text-sm text-muted-foreground">
          {mailbox.status}, {mailbox.member_ids.length} members
        </p>
        {agentic && <Badge variant="secondary">Agentic inbox</Badge>}
        {imap && <Badge variant="secondary">IMAP</Badge>}
        {folderRoles !== null && (
          <p className="text-sm text-muted-foreground">
            Inbox: {folderRoles.inbox ?? "none"}, Sent: {folderRoles.sent ?? "none"}, Trash:{" "}
            {folderRoles.trash ?? "none"}
          </p>
        )}
      </div>
      {agentic && (
        <AgenticMailboxNotice
          disconnected={disconnected}
          lastErrorId={mailbox.last_error_id}
          agenticEnabled={agenticEnabled}
        />
      )}
      {disconnected && !agentic && !imap && (
        <p className="text-sm text-destructive">
          {googleConfigured ? (
            <>
              Google disconnected this mailbox, so sync and sending are stopped. Reconnect it by
              signing in as {mailbox.email_address}.
            </>
          ) : (
            EMAIL_SYNC_STRINGS.gmailNotConfigured
          )}
        </p>
      )}
      {paused && !agentic && !imap && (
        <p className="text-sm text-destructive">{EMAIL_SYNC_STRINGS.pausedHint}</p>
      )}
      <p className="text-sm">
        Import: {mailbox.backfill_status ?? "pending"}
        {mailbox.backfill_error_id !== null ? ` (${mailbox.backfill_error_id})` : ""}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label htmlFor={`${mailbox.id}-name`} className="space-y-1 text-sm">
          Display name
          <Input
            id={`${mailbox.id}-name`}
            aria-label="Display name"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label htmlFor={`${mailbox.id}-overdue`} className="space-y-1 text-sm">
          Overdue after (hours)
          <Input
            id={`${mailbox.id}-overdue`}
            aria-label="Overdue after (hours)"
            type="number"
            min={1}
            value={overdue}
            onChange={(event) => setOverdue(event.target.value)}
          />
        </label>
      </div>
      <MultiCombobox
        ariaLabel="Mailbox members"
        values={members}
        onChange={setMembers}
        options={users.map((user) => ({ value: user.id, label: user.name }))}
      />
      {error !== null && <p role="alert">{teamMailboxErrorText(error)}</p>}
      <div className="flex gap-2">
        <Button disabled={pending} onClick={() => void save()}>
          Save mailbox
        </Button>
        {agentic ? (
          <>
            {agenticEnabled && (
              <Button variant="outline" disabled={pending} onClick={() => setAgenticDialog(true)}>
                Reconnect
              </Button>
            )}
            {!disconnected && (
              <Button variant="outline" disabled={pending} onClick={() => setConfirm(true)}>
                Disconnect
              </Button>
            )}
          </>
        ) : imap ? (
          <>
            {imapEnabled && (
              <Button variant="outline" disabled={pending} onClick={() => setImapDialog(true)}>
                Reconnect
              </Button>
            )}
            {!disconnected && (
              <Button variant="outline" disabled={pending} onClick={() => setConfirm(true)}>
                Disconnect
              </Button>
            )}
          </>
        ) : (
          <>
            {(disconnected || paused) && googleConfigured && (
              <Button variant="outline" disabled={pending} onClick={() => void reconnect()}>
                Reconnect
              </Button>
            )}
            {!disconnected && (
              <Button variant="outline" disabled={pending} onClick={() => setConfirm(true)}>
                Disconnect
              </Button>
            )}
          </>
        )}
      </div>
      {agentic && (
        <AgenticConnectDialog
          open={agenticDialog}
          onOpenChange={setAgenticDialog}
          reconnectTarget={{ accountId: mailbox.id, address: mailbox.email_address }}
        />
      )}
      {imap && (
        <ImapConnectDialog
          open={imapDialog}
          onOpenChange={setImapDialog}
          kind="team"
          reconnectTarget={{
            accountId: mailbox.id,
            address: mailbox.email_address,
            host: mailbox.provider_base_url ?? "",
            port: mailbox.imap_port,
            secure: mailbox.imap_secure,
            allowSelfSigned: mailbox.imap_allow_self_signed,
            smtpHost: mailbox.smtp_host,
            smtpPort: mailbox.smtp_port,
            smtpSecure: mailbox.smtp_secure,
          }}
        />
      )}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Disconnect team mailbox?"
        description="Sync and sending will stop. Stored conversations remain available."
        confirmLabel="Disconnect"
        onConfirm={() => void disconnect()}
        pending={pending}
      />
    </section>
  );
}
