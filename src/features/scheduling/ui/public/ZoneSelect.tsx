"use client";
import type React from "react";
import { Combobox } from "@/components/ui/Combobox";
import { FALLBACK_ZONE } from "@/lib/localDayRange";
import { PUBLIC_STRINGS } from "./strings";
import { zoneLabel } from "./visitorTime";

const T = PUBLIC_STRINGS.picker;

export function zoneOptions(current: string): { value: string; label: string }[] {
  const zones = new Set([current, FALLBACK_ZONE, ...Intl.supportedValuesOf("timeZone")]);
  return [...zones].sort().map((zone) => ({ value: zone, label: zoneLabel(zone) }));
}

export function ZoneSelect({
  zone,
  onChange,
}: {
  zone: string;
  onChange: (zone: string) => void;
}): React.ReactNode {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="shrink-0 text-muted-foreground">{T.timesIn}</span>
      <Combobox
        value={zone}
        onChange={onChange}
        options={zoneOptions(zone)}
        ariaLabel={T.timeZone(zoneLabel(zone))}
        triggerClassName="h-11 w-auto min-w-0 max-w-full md:h-9"
        contentClassName="w-72 max-w-[calc(100vw-2rem)] max-md:[&_[cmdk-input]]:h-11 max-md:[&_[cmdk-input]]:text-base max-md:[&_[cmdk-item]]:min-h-11"
      />
    </div>
  );
}
