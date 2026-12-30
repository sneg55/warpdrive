"use client";

import { KeyRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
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
import { CLIPBOARD_STRINGS } from "@/constants/clipboard";
import { NUMERIC_DATE_TIME_SECONDS_FORMAT } from "@/constants/dateFormats";
import { SETTINGS_STRINGS } from "@/constants/settingsStrings";
import {
  type ApiTokenView,
  adminCreateApiTokenAction,
  adminRevokeApiTokenAction,
} from "@/features/api/actions";
import {
  applyPendingRevocations,
  mergePendingCreates,
  type PendingRevocations,
} from "@/features/api/tokenListOverlay";
import { useCopyToClipboard } from "@/lib/clipboard/useCopyToClipboard";
import { formatDateTime } from "@/lib/formatDateTime";
import { useViewerZone } from "@/lib/useViewerZone";
import { readCsrfToken } from "@/utils/csrfCookie";
import { SettingsCard, SettingsCardBody, SettingsCardHeader } from "../SettingsSurface";

const S = SETTINGS_STRINGS;

export interface AdminApiTokenListItem {
  id: string;
  userId: string;
  userName: string;
  name: string;
  scopes: string[];
  createdAtIso: string;
  lastUsedAtIso: string | null;
  revokedAtIso: string | null;
}

export interface AdminApiTokenUser {
  id: string;
  name: string;
}

function formatDate(iso: string, timeZone: string | null): string {
  if (timeZone === null) return "";
  return formatDateTime(iso, timeZone, NUMERIC_DATE_TIME_SECONDS_FORMAT);
}

export function AdminApiTokensCard({
  tokens: serverTokens,
  users,
}: {
  tokens: AdminApiTokenListItem[];
  users: AdminApiTokenUser[];
}): React.ReactNode {
  const router = useRouter();
  const zone = useViewerZone();
  const nameInputId = useId();
  const readId = useId();
  const writeId = useId();
  const { status, copy } = useCopyToClipboard();
  const [createdTokens, setCreatedTokens] = useState<AdminApiTokenListItem[]>([]);
  const [revokedAt, setRevokedAt] = useState<PendingRevocations>(() => new Map());
  const tokens = applyPendingRevocations(
    mergePendingCreates(serverTokens, createdTokens),
    revokedAt,
  );
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [minting, setMinting] = useState(false);
  const [userId, setUserId] = useState(users[0]?.id ?? "");
  const [name, setName] = useState("");
  const [read, setRead] = useState(true);
  const [write, setWrite] = useState(true);
  const [created, setCreated] = useState<ApiTokenView | null>(null);

  const copyLabel = {
    idle: S.apiTokensCopy,
    copied: S.apiTokensCopied,
    failed: CLIPBOARD_STRINGS.failedLabel,
  }[status];

  async function mint(): Promise<void> {
    const scopes: Array<"read" | "write"> = [];
    if (read) scopes.push("read");
    if (write) scopes.push("write");
    setMinting(true);
    setError(null);
    try {
      const result = await adminCreateApiTokenAction({ userId, name, scopes }, readCsrfToken());
      if (!result.ok) {
        setError(S.adminApiTokensMintError);
        return;
      }
      setCreated(result.value);
      setName("");
      setCreatedTokens((current) => [
        {
          id: result.value.id,
          userId,
          userName: users.find((u) => u.id === userId)?.name ?? userId,
          name: result.value.name,
          scopes: result.value.scopes,
          createdAtIso: new Date().toISOString(),
          lastUsedAtIso: null,
          revokedAtIso: null,
        },
        ...current,
      ]);
      router.refresh();
    } catch {
      setError(S.adminApiTokensMintError);
    } finally {
      setMinting(false);
    }
  }

  async function revoke(id: string): Promise<void> {
    setPendingId(id);
    setError(null);
    try {
      const result = await adminRevokeApiTokenAction({ id }, readCsrfToken());
      if (!result.ok) {
        setError(S.adminApiTokensRevokeError);
        return;
      }
      setRevokedAt((current) => new Map(current).set(id, new Date().toISOString()));
      router.refresh();
    } catch {
      setError(S.adminApiTokensRevokeError);
    } finally {
      setPendingId(null);
    }
  }

  return (
    <SettingsCard>
      <SettingsCardHeader
        icon={<KeyRound className="size-4" aria-hidden="true" />}
        title={S.adminApiTokensTitle}
        description={S.adminApiTokensDescription}
      />
      <SettingsCardBody className="space-y-4">
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void mint();
          }}
        >
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{S.adminApiTokensUserLabel}</span>
            <Select
              value={userId}
              onChange={setUserId}
              options={users.map((u) => ({ value: u.id, label: u.name }))}
              ariaLabel={S.adminApiTokensUserLabel}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={nameInputId} className="text-sm font-medium">
              {S.apiTokensNameLabel}
            </label>
            <Input
              id={nameInputId}
              value={name}
              maxLength={200}
              onChange={(event) => setName(event.currentTarget.value)}
            />
          </div>
          <div className="flex items-center gap-2 text-sm">
            <Checkbox
              id={readId}
              checked={read}
              onCheckedChange={setRead}
              label={S.apiTokensScopeRead}
            />
            <label htmlFor={readId} className="cursor-pointer">
              {S.apiTokensScopeRead}
            </label>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <Checkbox
              id={writeId}
              checked={write}
              onCheckedChange={setWrite}
              label={S.apiTokensScopeWrite}
            />
            <label htmlFor={writeId} className="cursor-pointer">
              {S.apiTokensScopeWrite}
            </label>
          </div>
          <Button type="submit" disabled={minting || userId === ""}>
            {minting ? S.adminApiTokensMinting : S.adminApiTokensMint}
          </Button>
        </form>

        {tokens.length === 0 ? (
          <p className="text-sm text-muted-foreground">{S.adminApiTokensEmpty}</p>
        ) : (
          <ul className="divide-y border-t">
            {tokens.map((token) => (
              <li key={token.id} className="flex items-center gap-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {token.name} <span className="text-muted-foreground">· {token.userName}</span>
                  </p>
                  <p className="flex flex-wrap items-center gap-1.5">
                    {token.scopes.map((scope) => (
                      <Badge key={scope} variant="secondary">
                        {scope}
                      </Badge>
                    ))}
                    {token.revokedAtIso !== null ? (
                      <Badge variant="destructive">{S.adminApiTokensRevoked}</Badge>
                    ) : null}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {S.apiTokensCreated(formatDate(token.createdAtIso, zone))}
                  </p>
                </div>
                {token.revokedAtIso === null ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pendingId !== null}
                    onClick={() => void revoke(token.id)}
                  >
                    {pendingId === token.id ? S.apiTokensRevoking : S.apiTokensRevoke}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {error !== null ? (
          <p className="text-sm text-destructive" aria-live="polite">
            {error}
          </p>
        ) : null}
      </SettingsCardBody>

      <Dialog
        open={created !== null}
        onOpenChange={(open) => {
          if (open !== true) setCreated(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{S.apiTokensCreatedTitle}</DialogTitle>
            <DialogDescription>{S.apiTokensCreatedDescription}</DialogDescription>
          </DialogHeader>
          <div className="flex gap-2">
            <Input
              readOnly
              value={created?.token ?? ""}
              aria-label={S.apiTokensTokenLabel}
              className="font-mono text-xs"
              onFocus={(event) => event.currentTarget.select()}
            />
            <Button type="button" variant="outline" onClick={() => void copy(created?.token ?? "")}>
              {copyLabel}
            </Button>
          </div>
          <DialogFooter>
            <Button type="button" onClick={() => setCreated(null)}>
              {S.apiTokensDone}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SettingsCard>
  );
}
