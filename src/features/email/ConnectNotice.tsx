import { EMAIL_CONNECT_STATUS, type EmailConnectStatus } from "@/constants/emailConnect";
import { ERROR_IDS } from "@/constants/errorIds";
import { cn } from "@/lib/utils";

const NOTICE_TEXT: Partial<Record<EmailConnectStatus, string>> = {
  [EMAIL_CONNECT_STATUS.error]: "Connecting the mailbox failed. Try again.",
  [EMAIL_CONNECT_STATUS.syncNotQueued]: `The mailbox is connected, but its sync could not be queued (${ERROR_IDS.GMAIL_INITIAL_SYNC_NOT_QUEUED}). If no mail arrives, disconnect the mailbox and connect it again; stored mail is kept.`,
  [EMAIL_CONNECT_STATUS.accountMismatch]: `You signed in with a different Google account than this mailbox, so nothing changed (${ERROR_IDS.GMAIL_TEAM_MAILBOX_RECONNECT_MISMATCH}). Reconnect and sign in as the mailbox's own address.`,
};

function isKnownStatus(value: unknown): value is EmailConnectStatus {
  return Object.values<unknown>(EMAIL_CONNECT_STATUS).includes(value);
}

export function ConnectNotice({
  status,
  className,
}: {
  status: unknown;
  className?: string;
}): React.ReactNode {
  if (!isKnownStatus(status)) return null;
  const text = NOTICE_TEXT[status];
  if (text === undefined) return null;
  return (
    <p role="alert" className={cn("text-sm text-destructive", className)}>
      {text}
    </p>
  );
}
