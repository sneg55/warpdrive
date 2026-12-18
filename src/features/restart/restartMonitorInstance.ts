"use client";
import { HEALTH_PROBE_TIMEOUT_MS } from "@/constants/restart";
import { probeHealth } from "./healthProbe";
import { RestartMonitor } from "./restartMonitor";

export const restartMonitor = new RestartMonitor({
  probe: () => probeHealth(AbortSignal.timeout(HEALTH_PROBE_TIMEOUT_MS)),
  reload: () => window.location.reload(),
  schedule: (fn, ms) => {
    setTimeout(fn, ms);
  },
  jitter: Math.random,
});

export function reportPossibleRestart(): void {
  restartMonitor.reportSuspect();
}
