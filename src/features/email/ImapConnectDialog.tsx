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
import type { ClientError } from "@/types/actionResult";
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
  smtpSecure?: boolean | null;
  allowSelfSigned?: boolean | null;
}

const SECURITY_OPTIONS = [
  { value: "tls", label: "SSL/TLS" },
  { value: "starttls", label: "STARTTLS" },
] as const;

type ConnectionSecurity = (typeof SECURITY_OPTIONS)[number]["value"];

function defaultSmtpSecurity(target: ImapReconnectTarget | null): ConnectionSecurity {
  if (target?.smtpSecure === true) return "tls";
  if (target?.smtpSecure === false) return "starttls";
  if (target?.smtpPort === null || target?.smtpPort === undefined) return "tls";
  return target.smtpPort === 465 ? "tls" : "starttls";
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

function SecurityField({
  label,
  ariaLabel,
  value,
  onChange,
}: {
  label: string;
  ariaLabel: string;
  value: ConnectionSecurity;
  onChange: (value: ConnectionSecurity) => void;
}): React.ReactNode {
  return (
    <div className="space-y-1 text-sm">
      <span>{label}</span>
      <Select
        ariaLabel={ariaLabel}
        value={value}
        onChange={(next) => onChange(next === "starttls" ? "starttls" : "tls")}
        options={[...SECURITY_OPTIONS]}
      />
    </div>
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
  const [imapSecurity, setImapSecurity] = useState<ConnectionSecurity>(
    reconnectTarget?.secure === false ? "starttls" : "tls",
  );
  const [smtpSecurity, setSmtpSecurity] = useState<ConnectionSecurity>(
    defaultSmtpSecurity(reconnectTarget),
  );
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
      secure: imapSecurity === "tls",
      smtpSecure: smtpSecurity === "tls",
      ...(smtpHost.trim() !== "" ? { smtpHost: smtpHost.trim() } : {}),
      ...(smtpPort.trim() !== "" ? { smtpPort: Number(smtpPort) } : {}),
      ...(username.trim() !== "" ? { username: username.trim() } : {}),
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
  function submitRequest(): Promise<{ ok: boolean; error?: ClientError }> {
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
        setError(imapConnectMessage(result.error ?? { id: "" }));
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
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {reconnecting ? "Reconnect IMAP mailbox" : "Connect IMAP mailbox"}
          </DialogTitle>
          <DialogDescription>
            {reconnecting
              ? `Enter new credentials for ${reconnectTarget.address}.`
              : "Connect a mailbox over IMAP (for receiving) and SMTP (for sending mail)."}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="space-y-3">
            <fieldset aria-label="IMAP" className="space-y-3 rounded-lg border p-3">
              <p className="text-sm font-medium">IMAP</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_5rem_12rem] sm:items-end">
                <Field label="Hostname" value={host} onChange={setHost} />
                <Field label="Port" value={port} onChange={setPort} />
                <SecurityField
                  label="Connection security"
                  ariaLabel="IMAP connection security"
                  value={imapSecurity}
                  onChange={setImapSecurity}
                />
              </div>
            </fieldset>
            <fieldset aria-label="SMTP" className="space-y-3 rounded-lg border p-3">
              <p className="text-sm font-medium">SMTP</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_5rem_12rem] sm:items-end">
                <Field label="Hostname" value={smtpHost} onChange={setSmtpHost} />
                <Field label="Port" value={smtpPort} onChange={setSmtpPort} />
                <SecurityField
                  label="Connection security"
                  ariaLabel="SMTP connection security"
                  value={smtpSecurity}
                  onChange={setSmtpSecurity}
                />
              </div>
            </fieldset>
            {!reconnecting && (
              <Field label="Mailbox address" value={address} onChange={setAddress} />
            )}
            <Field label="Username" value={username} onChange={setUsername} />
            <Field label="Password" type="password" value={password} onChange={setPassword} />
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
          <DialogFooter className="mt-4">
            <Button type="submit" disabled={pending}>
              {reconnecting ? "Reconnect" : "Connect"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
