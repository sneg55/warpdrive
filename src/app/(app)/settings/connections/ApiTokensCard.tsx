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
import { CLIPBOARD_STRINGS } from "@/constants/clipboard";
import { NUMERIC_DATE_TIME_SECONDS_FORMAT } from "@/constants/dateFormats";
import { SETTINGS_STRINGS } from "@/constants/settingsStrings";
import {
  type ApiTokenView,
  createApiTokenAction,
  revokeApiTokenAction,
} from "@/features/api/actions";
import {
  mergePendingCreates,
  type PendingRevocations,
  unconfirmedCreates,
} from "@/features/api/tokenListOverlay";
import { useCopyToClipboard } from "@/lib/clipboard/useCopyToClipboard";
import { formatDateTime } from "@/lib/formatDateTime";
import { useViewerZone } from "@/lib/useViewerZone";
import { readCsrfToken } from "@/utils/csrfCookie";
import { SettingsCard, SettingsCardBody, SettingsCardHeader } from "../SettingsSurface";

const S = SETTINGS_STRINGS;

export interface ApiTokenListItem {
  id: string;
  name: string;
  scopes: string[];
  createdAtIso: string;
  lastUsedAtIso: string | null;
}

function formatDate(iso: string, timeZone: string | null): string {
  if (timeZone === null) return "";
  return formatDateTime(iso, timeZone, NUMERIC_DATE_TIME_SECONDS_FORMAT);
}

export function ApiTokensCard({
  tokens: serverTokens,
}: {
  tokens: ApiTokenListItem[];
}): React.ReactNode {
  const router = useRouter();
  const zone = useViewerZone();
  const nameInputId = useId();
  const readId = useId();
  const writeId = useId();
  const { status, copy } = useCopyToClipboard();
  const [createdTokens, setCreatedTokens] = useState<ApiTokenListItem[]>([]);
  const [seenServerTokens, setSeenServerTokens] = useState(serverTokens);
  if (seenServerTokens !== serverTokens) {
    setSeenServerTokens(serverTokens);
    setCreatedTokens((current) => unconfirmedCreates(serverTokens, current));
  }
  const [revokedAt, setRevokedAt] = useState<PendingRevocations>(() => new Map());
  const tokens = mergePendingCreates(serverTokens, createdTokens).filter(
    (token) => !revokedAt.has(token.id),
  );
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [read, setRead] = useState(true);
  const [write, setWrite] = useState(true);
  const [created, setCreated] = useState<ApiTokenView | null>(null);

  const copyLabel = {
    idle: S.apiTokensCopy,
    copied: S.apiTokensCopied,
    failed: CLIPBOARD_STRINGS.failedLabel,
  }[status];

  async function create(): Promise<void> {
    const scopes: Array<"read" | "write"> = [];
    if (read) scopes.push("read");
    if (write) scopes.push("write");
    setCreating(true);
    setCreateError(null);
    try {
      const result = await createApiTokenAction({ name, scopes }, readCsrfToken());
      if (!result.ok) {
        setCreateError(S.apiTokensCreateError);
        return;
      }
      setCreated(result.value);
      setCreateOpen(false);
      setName("");
      setRead(true);
      setWrite(true);
      setCreatedTokens((current) => [
        {
          id: result.value.id,
          name: result.value.name,
          scopes: result.value.scopes,
          createdAtIso: new Date().toISOString(),
          lastUsedAtIso: null,
        },
        ...current,
      ]);
      router.refresh();
    } catch {
      setCreateError(S.apiTokensCreateError);
    } finally {
      setCreating(false);
    }
  }

  async function revoke(id: string): Promise<void> {
    setPendingId(id);
    setRevokeError(null);
    try {
      const result = await revokeApiTokenAction({ id }, readCsrfToken());
      if (!result.ok) {
        setRevokeError(S.apiTokensRevokeError);
        return;
      }
      setRevokedAt((current) => new Map(current).set(id, new Date().toISOString()));
      router.refresh();
    } catch {
      setRevokeError(S.apiTokensRevokeError);
    } finally {
      setPendingId(null);
    }
  }

  function setCreateDialogOpen(open: boolean): void {
    setCreateOpen(open);
    setCreateError(null);
  }

  return (
    <SettingsCard>
      <SettingsCardHeader
        icon={<KeyRound className="size-4" aria-hidden="true" />}
        title={S.apiTokensList}
        description={S.apiTokensListDescription}
        actions={
          <Button type="button" onClick={() => setCreateDialogOpen(true)}>
            {S.apiTokensCreate}
          </Button>
        }
      />
      <SettingsCardBody className="p-0">
        {tokens.length === 0 ? (
          <p className="p-5 text-sm text-muted-foreground">{S.apiTokensEmpty}</p>
        ) : (
          <ul className="divide-y">
            {tokens.map((token) => (
              <li key={token.id} className="flex items-center gap-4 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{token.name}</p>
                  <p className="flex flex-wrap gap-1.5">
                    {token.scopes.map((scope) => (
                      <Badge key={scope} variant="secondary">
                        {scope}
                      </Badge>
                    ))}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {S.apiTokensCreated(formatDate(token.createdAtIso, zone))}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {token.lastUsedAtIso === null
                      ? S.apiTokensNeverUsed
                      : S.apiTokensLastUsed(formatDate(token.lastUsedAtIso, zone))}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={pendingId !== null}
                  onClick={() => void revoke(token.id)}
                >
                  {pendingId === token.id ? S.apiTokensRevoking : S.apiTokensRevoke}
                </Button>
              </li>
            ))}
          </ul>
        )}
        {revokeError !== null ? (
          <p className="border-t px-5 py-3 text-sm text-destructive" aria-live="polite">
            {revokeError}
          </p>
        ) : null}
      </SettingsCardBody>

      <Dialog open={createOpen} onOpenChange={setCreateDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{S.apiTokensCreateTitle}</DialogTitle>
            <DialogDescription>{S.apiTokensCreateDescription}</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void create();
            }}
          >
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
            <div className="flex flex-col gap-2">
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
            </div>
            {createError !== null ? (
              <p className="text-sm text-destructive" role="alert">
                {createError}
              </p>
            ) : null}
            <DialogFooter>
              <Button type="submit" disabled={creating}>
                {creating ? S.apiTokensCreating : S.apiTokensSubmit}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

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
