"use client";
import { Mail } from "lucide-react";
import { useRouter } from "next/navigation";
import type React from "react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ERROR_IDS } from "@/constants/errorIds";
import { connectGmailStart, disconnectMailboxAction } from "@/features/email/actions";
import { ImapConnectDialog } from "@/features/email/ImapConnectDialog";
import type { ProviderKind } from "@/features/email/provider/types";
import { deniedContent } from "@/features/permissions/deniedMessage";
import { useViewerZone } from "@/lib/useViewerZone";
import { readCsrfToken } from "@/utils/csrfCookie";
import {
  SettingsCard,
  SettingsCardBody,
  SettingsCardFooter,
  SettingsCardHeader,
} from "../SettingsSurface";
import { formatSyncAt } from "./lastSyncedLabel";
import { mailboxDisplayHealth, mailboxDotClass, mailboxStatusLabel } from "./statusLabel";
import { EMAIL_SYNC_STRINGS } from "./strings";

const S = EMAIL_SYNC_STRINGS;

export interface MailboxView {
  id: string;
  emailAddress: string;
  status: "connected" | "disconnected" | "error";
  lastSyncAtIso: string | null;
  lastErrorId: string | null;
  provider: ProviderKind;
  providerBaseUrl?: string | null;
  smtpHost?: string | null;
  smtpPort?: number | null;
  imapPort?: number | null;
  imapSecure?: boolean | null;
  imapAllowSelfSigned?: boolean | null;
  smtpSecure?: boolean | null;
}

function formatSync(iso: string | null, timeZone: string | null): string | null {
  if (iso === null) return S.neverSynced;
  return timeZone === null ? null : S.lastSynced(formatSyncAt(iso, timeZone));
}

function connectError(errorId: string): string {
  return errorId === ERROR_IDS.GMAIL_NOT_CONFIGURED ? S.gmailNotConfigured : S.actionError;
}

function MailboxActionButton({
  connected,
  hasMailbox,
  pending,
  googleConfigured,
  onConnect,
  onDisconnect,
}: {
  connected: boolean;
  hasMailbox: boolean;
  pending: boolean;
  googleConfigured: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
}): React.ReactNode {
  if (connected) {
    return (
      <Button type="button" variant="outline" disabled={pending} onClick={onDisconnect}>
        {pending ? S.disconnecting : S.disconnect}
      </Button>
    );
  }
  if (!googleConfigured)
    return <p className="text-sm text-muted-foreground">{S.gmailNotConfigured}</p>;
  return (
    <Button type="button" disabled={pending} onClick={onConnect}>
      {pending ? S.connecting : hasMailbox ? S.reconnect : S.connect}
    </Button>
  );
}

export function EmailSyncClient({
  mailbox,
  googleConfigured = true,
  imapEnabled = false,
}: {
  mailbox: MailboxView | null;
  googleConfigured?: boolean;
  imapEnabled?: boolean;
}): React.ReactNode {
  const router = useRouter();
  const timeZone = useViewerZone();
  const [now, setNow] = useState<Date | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setNow(new Date()), []);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imapDialog, setImapDialog] = useState<"connect" | "reconnect" | null>(null);
  const connected = mailbox !== null && mailbox.status === "connected";
  const isImap = mailbox !== null && mailbox.provider === "imap";
  const health = mailboxDisplayHealth(mailbox, now);

  async function startConnect(): Promise<void> {
    setPending(true);
    setError(null);
    try {
      const result = await connectGmailStart();
      if (result.ok) {
        window.location.href = result.value.url;
        return;
      }
      setPending(false);
      setError(connectError(result.error.id));
    } catch {
      setPending(false);
      setError(S.actionError);
    }
  }

  async function disconnect(): Promise<void> {
    if (mailbox === null) return;
    setPending(true);
    setError(null);
    const r = await disconnectMailboxAction(readCsrfToken(), { accountId: mailbox.id });
    setPending(false);
    if (r.ok) {
      router.refresh();
    } else {
      setError(
        r.error.id === ERROR_IDS.PERM_DENIED ? deniedContent(r.error.denial).body : S.actionError,
      );
    }
  }

  return (
    <SettingsCard>
      <SettingsCardHeader
        icon={<Mail className="size-4" aria-hidden="true" />}
        title="Gmail connection"
        description="Connect one mailbox to sync messages and activity."
      />
      <SettingsCardBody>
        <div className="mb-1 flex items-center gap-2">
          <span
            data-status={mailbox?.status ?? "none"}
            data-health={health}
            className={`inline-block h-2 w-2 rounded-full ${mailboxDotClass(health)}`}
          />
          <span className="text-sm font-medium">{mailboxStatusLabel(mailbox, now)}</span>
        </div>
        {mailbox !== null ? (
          <>
            <p className="text-sm text-muted-foreground">{S.connectedAs(mailbox.emailAddress)}</p>
            <p className="text-sm text-muted-foreground">
              {formatSync(mailbox.lastSyncAtIso, timeZone)}
            </p>
            {health === "stalled" ? (
              <p className="rounded-md border border-warning/40 bg-warning/10 p-2 text-sm">
                {S.stalledHint}
              </p>
            ) : null}
            {mailbox.lastErrorId !== null ? (
              <p className="text-sm text-red-600">
                {S.lastErrorLabel}: {mailbox.lastErrorId}
              </p>
            ) : null}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{S.notConnected}</p>
        )}
      </SettingsCardBody>

      <SettingsCardFooter>
        {error !== null ? <span className="mr-auto text-sm text-red-600">{error}</span> : null}
        {mailbox === null && (
          <div className="flex items-center gap-2">
            {imapEnabled && (
              <Button type="button" variant="outline" onClick={() => setImapDialog("connect")}>
                Connect IMAP
              </Button>
            )}
            <MailboxActionButton
              connected={false}
              hasMailbox={false}
              pending={pending}
              googleConfigured={googleConfigured}
              onConnect={() => void startConnect()}
              onDisconnect={() => void disconnect()}
            />
          </div>
        )}
        {mailbox !== null && isImap && (
          <div className="flex items-center gap-2">
            {imapEnabled && (
              <Button type="button" variant="outline" onClick={() => setImapDialog("reconnect")}>
                {S.reconnect}
              </Button>
            )}
            <Button type="button" disabled={pending} onClick={() => void disconnect()}>
              {pending ? S.disconnecting : S.disconnect}
            </Button>
          </div>
        )}
        {mailbox !== null && !isImap && (
          <MailboxActionButton
            connected={connected}
            hasMailbox
            pending={pending}
            googleConfigured={googleConfigured}
            onConnect={() => void startConnect()}
            onDisconnect={() => void disconnect()}
          />
        )}
      </SettingsCardFooter>
      {imapDialog !== null && (
        <ImapConnectDialog
          open
          onOpenChange={(openNext) => {
            if (!openNext) setImapDialog(null);
          }}
          kind="personal"
          reconnectTarget={
            imapDialog === "reconnect" && mailbox !== null
              ? {
                  accountId: mailbox.id,
                  address: mailbox.emailAddress,
                  host: mailbox.providerBaseUrl ?? "",
                  port: mailbox.imapPort ?? null,
                  secure: mailbox.imapSecure ?? null,
                  allowSelfSigned: mailbox.imapAllowSelfSigned ?? null,
                  smtpHost: mailbox.smtpHost ?? null,
                  smtpPort: mailbox.smtpPort ?? null,
                  smtpSecure: mailbox.smtpSecure ?? null,
                }
              : null
          }
        />
      )}
    </SettingsCard>
  );
}
