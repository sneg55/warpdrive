"use client";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { ToggleField } from "@/components/ui/ToggleField";
import {
  TEAM_MAILBOX_BACKFILL_CHOICES,
  TEAM_MAILBOX_DEFAULT_BACKFILL,
} from "@/constants/teamMailbox";
import { readCsrfToken } from "@/utils/csrfCookie";
import { connectImapMailboxAction, reconnectImapMailboxAction } from "./imapConnect";
import { imapConnectMessage } from "./imapConnectMessages";

export interface ImapReconnectTarget {
  accountId: string;
  address: string;
  host: string;
  port?: number | null;
  secure?: boolean | null;
  smtpHost?: string | null;
  smtpPort?: number | null;
  allowSelfSigned?: boolean | null;
}

function Field({
  label,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
}): React.ReactNode {
  const id = useId();
  return (
    <label htmlFor={id} className="block space-y-1 text-sm">
      {label}
      <Input
        id={id}
        type={type}
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

export function ImapConnectDialog({
  open,
  onOpenChange,
  kind,
  reconnectTarget,
  defaultAddress,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: "personal" | "team";
  reconnectTarget: ImapReconnectTarget | null;
  defaultAddress?: string;
}): React.ReactNode {
  const router = useRouter();
  const [host, setHost] = useState(reconnectTarget?.host ?? "");
  const [port, setPort] = useState(
    reconnectTarget?.port === null || reconnectTarget?.port === undefined
      ? ""
      : String(reconnectTarget.port),
  );
  const [smtpHost, setSmtpHost] = useState(reconnectTarget?.smtpHost ?? "");
  const [smtpPort, setSmtpPort] = useState(
    reconnectTarget?.smtpPort === null || reconnectTarget?.smtpPort === undefined
      ? ""
      : String(reconnectTarget.smtpPort),
  );
  const [address, setAddress] = useState(defaultAddress ?? "");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [secure, setSecure] = useState(reconnectTarget?.secure ?? true);
  const [allowSelfSigned, setAllowSelfSigned] = useState(reconnectTarget?.allowSelfSigned ?? false);
  const [displayName, setDisplayName] = useState("");
  const [backfill, setBackfill] = useState(String(TEAM_MAILBOX_DEFAULT_BACKFILL));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const historyLabelId = useId();
  const reconnecting = reconnectTarget !== null;
  function changeOpen(next: boolean): void {
    if (!next) setPassword("");
    onOpenChange(next);
  }
  function endpointFields(): Record<string, unknown> {
    return {
      host,
      ...(port.trim() !== "" ? { port: Number(port) } : {}),
      secure,
      ...(smtpHost.trim() !== "" ? { smtpHost: smtpHost.trim() } : {}),
      ...(smtpPort.trim() !== "" ? { smtpPort: Number(smtpPort) } : {}),
      username: username.trim() !== "" ? username.trim() : reconnectTarget?.address,
      password,
      allowSelfSigned,
    };
  }
  function connectFields(): Record<string, unknown> {
    return {
      ...endpointFields(),
      kind,
      address,
      ...(kind === "team"
        ? {
            ...(displayName.trim() !== "" ? { displayName: displayName.trim() } : {}),
            backfillDays: Number(backfill),
          }
        : {}),
    };
  }
  function submitRequest(): Promise<{ ok: boolean; error?: { id: string } }> {
    return reconnecting
      ? reconnectImapMailboxAction(readCsrfToken(), {
          ...endpointFields(),
          kind,
          accountId: reconnectTarget.accountId,
        })
      : connectImapMailboxAction(readCsrfToken(), connectFields());
  }
  async function submit(): Promise<void> {
    setPending(true);
    setError(null);
    try {
      const result = await submitRequest();
      if (!result.ok) {
        setError(imapConnectMessage(result.error?.id ?? ""));
        return;
      }
      onOpenChange(false);
      router.refresh();
    } finally {
      setPassword("");
      setPending(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {reconnecting ? "Reconnect IMAP mailbox" : "Connect IMAP mailbox"}
          </DialogTitle>
          <DialogDescription>
            {reconnecting
              ? `Enter new credentials for ${reconnectTarget.address}.`
              : "Connect a mailbox over IMAP and SMTP, for example Fastmail, iCloud or Dovecot."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-[1fr_5rem] gap-3">
            <Field label="IMAP host" value={host} onChange={setHost} />
            <Field label="Port" value={port} onChange={setPort} />
          </div>
          <div className="grid grid-cols-[1fr_5rem] gap-3">
            <Field label="SMTP host" value={smtpHost} onChange={setSmtpHost} />
            <Field label="SMTP port" value={smtpPort} onChange={setSmtpPort} />
          </div>
          {!reconnecting && <Field label="Mailbox address" value={address} onChange={setAddress} />}
          <Field label="Username" value={username} onChange={setUsername} />
          <Field label="Password" type="password" value={password} onChange={setPassword} />
          <ToggleField label="Implicit TLS" checked={secure} onCheckedChange={setSecure} />
          <ToggleField
            label="Allow self-signed certificates"
            checked={allowSelfSigned}
            onCheckedChange={setAllowSelfSigned}
          />
          {kind === "team" && !reconnecting && (
            <>
              <Field label="Display name" value={displayName} onChange={setDisplayName} />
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
            </>
          )}
          {error !== null && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button disabled={pending} onClick={() => void submit()}>
            {reconnecting ? "Reconnect" : "Connect"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
