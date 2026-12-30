"use client";
import type React from "react";
import { SHORT_MONTH_DATE_FORMAT } from "@/constants/dateFormats";
import { useLocalNow } from "@/features/activities/useLocalNow";
import { CollapsibleSection } from "@/features/deal-workspace/CollapsibleSection";
import { FieldRow } from "@/features/deal-workspace/sidebar/FieldRow";
import { calendarDaysBetween } from "@/lib/calendarDays";
import { formatDateTime } from "@/lib/formatDateTime";
import { trpc } from "@/lib/trpc-client";
import { useViewerZone } from "@/lib/useViewerZone";

function capitalize(key: string): string {
  return key.length === 0 ? key : key[0]?.toUpperCase() + key.slice(1);
}

export function ContactOverviewSection({
  entityType,
  entityId,
}: {
  entityType: "person" | "organization";
  entityId: string;
}): React.ReactNode {
  const zone = useViewerZone();
  const stats = trpc.contacts.activityStats.useQuery({ entityType, entityId }).data;
  const total = stats?.total ?? 0;
  const byType = stats?.byType ?? {};
  const mostActiveUsers = stats?.mostActiveUsers ?? [];
  const lastActivityAt = stats?.lastActivityAt ?? null;
  const now = useLocalNow();
  const inactiveDays =
    lastActivityAt === null || now === null || zone === null
      ? null
      : Math.max(0, calendarDaysBetween(new Date(lastActivityAt), now, zone));

  return (
    <CollapsibleSection title="Overview">
      <FieldRow label="Total activities">
        <span className="tabular-nums">{total}</span>
      </FieldRow>
      {Object.entries(byType).map(([key, count]) => (
        <FieldRow key={key} label={capitalize(key)}>
          <span className="tabular-nums">{count}</span>
        </FieldRow>
      ))}
      <FieldRow label="Most active users" empty={mostActiveUsers.length === 0}>
        {mostActiveUsers.length > 0
          ? mostActiveUsers.map((u) => `${u.name} (${u.count})`).join(", ")
          : "-"}
      </FieldRow>
      <FieldRow label="Last activity" empty={lastActivityAt === null}>
        {lastActivityAt !== null ? (
          <span className="tabular-nums">
            {zone === null ? "" : formatDateTime(lastActivityAt, zone, SHORT_MONTH_DATE_FORMAT)}
          </span>
        ) : (
          "-"
        )}
      </FieldRow>
      <FieldRow label="Inactive" empty={inactiveDays === null}>
        {inactiveDays !== null ? (
          <span>
            <span className="tabular-nums">{inactiveDays}</span> days
          </span>
        ) : (
          "-"
        )}
      </FieldRow>
    </CollapsibleSection>
  );
}
