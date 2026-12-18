"use client";
import type React from "react";
import { Button } from "@/components/ui/Button";
import { EMAIL_SYNC_STRINGS } from "./strings";

const S = EMAIL_SYNC_STRINGS;

function DisconnectButton({
  pending,
  onDisconnect,
}: {
  pending: boolean;
  onDisconnect: () => void;
}): React.ReactNode {
  return (
    <Button type="button" variant="outline" disabled={pending} onClick={onDisconnect}>
      {pending ? S.disconnecting : S.disconnect}
    </Button>
  );
}

function ConnectButton({
  hasMailbox,
  pending,
  googleConfigured,
  onConnect,
}: {
  hasMailbox: boolean;
  pending: boolean;
  googleConfigured: boolean;
  onConnect: () => void;
}): React.ReactNode {
  if (!googleConfigured)
    return <p className="text-sm text-muted-foreground">{S.gmailNotConfigured}</p>;
  return (
    <Button type="button" disabled={pending} onClick={onConnect}>
      {pending ? S.connecting : hasMailbox ? S.reconnect : S.connect}
    </Button>
  );
}

export function MailboxActionButton({
  connected,
  paused,
  hasMailbox,
  pending,
  googleConfigured,
  onConnect,
  onDisconnect,
}: {
  connected: boolean;
  paused: boolean;
  hasMailbox: boolean;
  pending: boolean;
  googleConfigured: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
}): React.ReactNode {
  if (paused)
    return (
      <div className="flex items-center gap-2">
        <ConnectButton
          hasMailbox
          pending={pending}
          googleConfigured={googleConfigured}
          onConnect={onConnect}
        />
        <DisconnectButton pending={pending} onDisconnect={onDisconnect} />
      </div>
    );
  if (connected) return <DisconnectButton pending={pending} onDisconnect={onDisconnect} />;
  return (
    <ConnectButton
      hasMailbox={hasMailbox}
      pending={pending}
      googleConfigured={googleConfigured}
      onConnect={onConnect}
    />
  );
}
