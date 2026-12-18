"use client";
import { useRouter } from "next/navigation";
import type React from "react";
import { useId, useState } from "react";
import { useActionError } from "@/components/shell/ActionErrorProvider";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ENRICHMENT_STRINGS } from "@/constants/enrichmentStrings";
import type { EnrichEntity } from "@/features/enrichment/canonical";
import type { QuotaRemaining } from "@/features/enrichment/providers/types";
import {
  clearMappingAction,
  clearProviderKeyAction,
  setCacheTtlAction,
  setMappingAction,
  setProviderEnabledAction,
  setProviderKeyAction,
  testProviderAction,
} from "@/features/enrichment/settingsActions";
import { trpc } from "@/lib/trpc-client";
import type { ClientError } from "@/types/actionResult";
import { readCsrfToken } from "@/utils/csrfCookie";
import { SettingsCard, SettingsCardBody, SettingsCardHeader } from "../SettingsSurface";
import { type MappingRow, MappingTable } from "./MappingTable";
import { ProviderCard, type ProviderCardView } from "./ProviderCard";
import { decodeTarget } from "./targetOptions";
import { useCooldownClock } from "./useCooldownClock";

const S = ENRICHMENT_STRINGS.settings;
const MAX_TTL_DAYS = 365;

function verdictOf(kind: string): string {
  if (kind === "ok") return S.testOk;
  if (kind === "no_match") return S.testNoMatch;
  const known = Object.hasOwn(ENRICHMENT_STRINGS.outcome, kind);
  return S.testFailed(
    known ? ENRICHMENT_STRINGS.outcome[kind as keyof typeof ENRICHMENT_STRINGS.outcome] : kind,
  );
}

function without(current: ReadonlySet<string>, key: string): ReadonlySet<string> {
  const next = new Set(current);
  next.delete(key);
  return next;
}

type ActionResult = { ok: true } | { ok: false; error: ClientError };
type TestVerdict = {
  text: string;
  quota: QuotaRemaining | null;
  notEntitled: readonly string[] | null;
};

export interface MappingSection {
  entity: EnrichEntity;
  title: string;
  rows: MappingRow[];
  hasCustomFields: boolean;
}

export function EnrichmentClient({
  providers,
  person,
  organization,
  cacheTtlDays,
}: {
  providers: ProviderCardView[];
  person: MappingSection;
  organization: MappingSection;
  cacheTtlDays: number;
}): React.ReactNode {
  const router = useRouter();
  const reportError = useActionError();
  const utils = trpc.useUtils();
  const ttlFieldId = useId();
  const [ttl, setTtl] = useState(String(cacheTtlDays));
  const [ttlError, setTtlError] = useState<string | null>(null);
  const [testing, setTesting] = useState<ReadonlySet<string>>(() => new Set());
  const [testResults, setTestResults] = useState<Record<string, TestVerdict | null>>({});
  const now = useCooldownClock(providers.map((p) => p.throttledUntilIso));
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());
  const [mappingPending, setMappingPending] = useState<ReadonlySet<string>>(() => new Set());

  async function run(action: Promise<ActionResult>): Promise<void> {
    try {
      const result = await action;
      if (!result.ok) {
        reportError(result.error);
        return;
      }
      await utils.enrichment.status.invalidate();
      router.refresh();
    } catch {
      reportError();
    }
  }

  async function runForProvider(provider: string, action: Promise<ActionResult>): Promise<void> {
    setPending((current) => new Set(current).add(provider));
    try {
      await run(action);
    } finally {
      setPending((current) => without(current, provider));
    }
  }

  async function test(provider: string): Promise<void> {
    setTesting((current) => new Set(current).add(provider));
    setTestResults((current) => ({ ...current, [provider]: null }));
    try {
      const result = await testProviderAction({ provider }, readCsrfToken());
      if (!result.ok) {
        reportError(result.error);
        return;
      }
      setTestResults((current) => ({
        ...current,
        [provider]: {
          text: verdictOf(result.kind),
          quota: result.quotaRemaining ?? null,
          notEntitled: result.notEntitled ?? null,
        },
      }));
      await utils.enrichment.status.invalidate();
      router.refresh();
    } catch {
      reportError();
    } finally {
      setTesting((current) => without(current, provider));
    }
  }

  function forgetVerdict(provider: string): void {
    setTestResults((current) => ({ ...current, [provider]: null }));
  }

  async function selectTarget(
    section: MappingSection,
    canonicalKey: string,
    value: string,
  ): Promise<void> {
    const target = decodeTarget(value);
    const csrf = readCsrfToken();
    setMappingPending((current) => new Set(current).add(canonicalKey));
    try {
      await run(
        target === null
          ? clearMappingAction({ entity: section.entity, canonicalKey }, csrf)
          : setMappingAction({ entity: section.entity, canonicalKey, target }, csrf),
      );
    } finally {
      setMappingPending((current) => without(current, canonicalKey));
    }
  }

  function saveTtl(): void {
    const raw = ttl.trim();
    const days = Number(raw);
    if (raw === "" || !Number.isInteger(days) || days < 0 || days > MAX_TTL_DAYS) {
      setTtlError(S.cacheInvalid);
      return;
    }
    setTtlError(null);
    void run(setCacheTtlAction({ days }, readCsrfToken()));
  }

  return (
    <>
      {providers.map((view) => (
        <ProviderCard
          key={view.provider}
          view={view}
          now={now}
          pending={pending.has(view.provider)}
          onToggle={(enabled) =>
            void runForProvider(
              view.provider,
              setProviderEnabledAction({ provider: view.provider, enabled }, readCsrfToken()),
            )
          }
          onSaveKey={(apiKey) => {
            forgetVerdict(view.provider);
            void runForProvider(
              view.provider,
              setProviderKeyAction({ provider: view.provider, apiKey }, readCsrfToken()),
            );
          }}
          onRemoveKey={() => {
            forgetVerdict(view.provider);
            void runForProvider(
              view.provider,
              clearProviderKeyAction({ provider: view.provider }, readCsrfToken()),
            );
          }}
          onTest={() => void test(view.provider)}
          testing={testing.has(view.provider)}
          testResult={testResults[view.provider]?.text ?? null}
          testQuota={testResults[view.provider]?.quota ?? null}
          testNotEntitled={testResults[view.provider]?.notEntitled ?? null}
        />
      ))}

      <SettingsCard>
        <SettingsCardHeader title={S.mappingTitle} description={S.mappingDescription} />
        <SettingsCardBody className="space-y-6">
          {[person, organization].map((section) => (
            <MappingTable
              key={section.entity}
              title={section.title}
              rows={section.rows}
              hasCustomFields={section.hasCustomFields}
              busyKeys={mappingPending}
              onSelect={(canonicalKey, value) => void selectTarget(section, canonicalKey, value)}
            />
          ))}
        </SettingsCardBody>
      </SettingsCard>

      <SettingsCard>
        <SettingsCardHeader title={S.cacheTitle} description={S.cacheDescription} />
        <SettingsCardBody className="space-y-2">
          <label htmlFor={ttlFieldId} className="block text-sm font-medium">
            {S.cacheLabel}
          </label>
          <div className="flex items-center gap-2">
            <Input
              id={ttlFieldId}
              type="number"
              min={0}
              max={MAX_TTL_DAYS}
              value={ttl}
              className="w-32"
              onChange={(e) => setTtl(e.target.value)}
            />
            <Button size="sm" onClick={saveTtl}>
              {S.cacheSave}
            </Button>
          </div>
          {ttlError !== null && <p className="text-sm text-destructive">{ttlError}</p>}
        </SettingsCardBody>
      </SettingsCard>
    </>
  );
}
