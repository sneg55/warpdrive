"use client";

import type React from "react";
import { useState } from "react";
import { DatePicker } from "@/components/ui/DatePicker";
import { parseYmd } from "@/components/ui/dateFormat";
import { resolveRangePreset, type YmdRange } from "@/components/ui/rangePresets";
import { Select } from "@/components/ui/Select";
import { STRINGS } from "@/constants/strings";
import { useLocalNow } from "@/features/activities/useLocalNow";
import { trpc } from "@/lib/trpc-client";
import { useViewerZone } from "@/lib/useViewerZone";
import { zonedYmd } from "@/lib/zonedDay";
import type { OwnerScope } from "@/types/stats";
import { ActivityTypesWidget, LostReasonsWidget } from "./Breakdowns";
import { GoalsWidget } from "./GoalsWidget";
import { OwnerScopeSelect } from "./OwnerScopeSelect";
import { Scoreboard } from "./Scoreboard";
import { WonTrendWidget } from "./TrendWidget";
import { ActivitiesWidget, DealPerformanceWidget, FunnelWidget, StageSumsWidget } from "./widgets";

const ALL_PIPELINES = "all";

const ME_SCOPE: OwnerScope = { kind: "me" };

interface DashboardProps {
  canViewOthers: boolean;
  canManageGoals?: boolean;
  today: string | null;
  currency: string;
  defaultPipelineId?: string | null;
  headerSection?: React.ReactNode;
}

export function Dashboard({ today: profileToday, ...props }: DashboardProps): React.ReactNode {
  const zone = useViewerZone();
  const now = useLocalNow();
  const today = profileToday ?? (zone === null || now === null ? null : zonedYmd(now, zone));
  if (zone === null || today === null) return <p className="p-6">{STRINGS.dashboard.loading}</p>;
  return <DashboardForDay {...props} today={today} zone={zone} />;
}

function DashboardForDay({
  canViewOthers,
  canManageGoals = false,
  currency,
  today,
  zone,
  headerSection,
}: DashboardProps & { today: string; zone: string }) {
  const [ownerScope, setOwnerScope] = useState<OwnerScope>(ME_SCOPE);
  const [initial] = useState(() => resolveRangePreset("this_month", parseYmd(today) ?? new Date()));
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const setRange = (range: YmdRange): void => {
    setFrom(range.from);
    setTo(range.to);
  };
  const [selectedPipelineId, setSelectedPipelineId] = useState<string>(ALL_PIPELINES);

  const pipelinesQ = trpc.pipeline.list.useQuery();
  const pipelines = pipelinesQ.data ?? [];
  const pipelineOptions = [
    { value: ALL_PIPELINES, label: STRINGS.dashboard.allPipelines },
    ...pipelines.map((p) => ({ value: p.id, label: p.name })),
  ];

  const pipelineId = selectedPipelineId === ALL_PIPELINES ? null : selectedPipelineId;

  const ownerOptionsQ = trpc.stats.ownerOptions.useQuery(undefined, { enabled: canViewOthers });
  const goalsQ = trpc.goals.list.useQuery({ on: today, ownerScope, timeZone: zone });

  const data = trpc.stats.dashboard.useQuery({
    pipelineId,
    ownerScope,
    from,
    to,
    timeZone: zone,
  });

  const result = !data.isLoading && !data.isError ? data.data : undefined;

  let body: React.ReactNode;
  if (data.isLoading) {
    body = <p>{STRINGS.dashboard.loading}</p>;
  } else if (data.isError) {
    body = <p className="text-muted-foreground">{STRINGS.dashboard.statsUnavailable}</p>;
  } else if (result === undefined) {
    body = <p>{STRINGS.dashboard.loading}</p>;
  } else {
    body = (
      <div className="space-y-4">
        <Scoreboard
          deals={result.dealPerformance}
          won={result.wonDealStats}
          activities={result.activities}
          winRate={result.winRate}
          currency={currency}
          drillDown={{ owner: result.effectiveOwnerScope, pipelineId, from, to }}
        />
        <GoalsWidget data={goalsQ.data ?? []} currency={currency} canManage={canManageGoals} />
        <WonTrendWidget data={result.wonTrend} currency={currency} />
        <div className="grid gap-4 md:grid-cols-2">
          <DealPerformanceWidget data={result.dealPerformance} currency={currency} />
          <FunnelWidget data={result.funnel} ownerScope={result.effectiveOwnerScope} />
          <ActivitiesWidget data={result.activities} />
          <StageSumsWidget data={result.stageSums} currency={currency} />
          <ActivityTypesWidget data={result.activitiesByType} />
          <LostReasonsWidget data={result.lostReasons} currency={currency} />
        </div>
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-balance text-display font-[450] leading-tight tracking-tight">
          {STRINGS.dashboard.title}
        </h1>
        {headerSection}
        <OwnerScopeSelect
          value={result?.effectiveOwnerScope ?? ownerScope}
          onChange={setOwnerScope}
          canViewOthers={canViewOthers}
          users={ownerOptionsQ.data?.users ?? []}
          teams={ownerOptionsQ.data?.teams ?? []}
        />
        <div className="flex items-center gap-2">
          <DatePicker
            ariaLabel={STRINGS.dashboard.rangeStartLabel}
            value={from}
            onChange={(v) => setFrom(v ?? initial.from)}
            onPresetRange={setRange}
          />
          <span aria-hidden="true">{STRINGS.dashboard.rangeSeparator}</span>
          <DatePicker
            ariaLabel={STRINGS.dashboard.rangeEndLabel}
            value={to}
            onChange={(v) => setTo(v ?? initial.to)}
            onPresetRange={setRange}
          />
        </div>
        <Select
          ariaLabel={STRINGS.dashboard.pipelineLabel}
          value={selectedPipelineId}
          onChange={(v) => setSelectedPipelineId(v)}
          options={pipelineOptions}
        />
      </div>
      {body}
    </div>
  );
}
