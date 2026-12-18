import {
  RESTART_CONFIRM_DELAYS_MS,
  RESTART_POLL_JITTER_MS,
  RESTART_POLL_MS,
} from "@/constants/restart";
import type { HealthReading } from "./healthProbe";

export interface RestartMonitorDeps {
  probe: () => Promise<HealthReading>;
  reload: () => void;
  schedule: (fn: () => void, ms: number) => void;
  jitter: () => number;
}

type State = "idle" | "checking" | "restarting";

export class RestartMonitor {
  private state: State = "idle";
  private readonly listeners = new Set<() => void>();

  constructor(private readonly deps: RestartMonitorDeps) {}

  isRestarting(): boolean {
    return this.state === "restarting";
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  reportSuspect(): void {
    if (this.state !== "idle") return;
    this.state = "checking";
    this.confirm(0);
  }

  private confirm(step: number): void {
    const delay = RESTART_CONFIRM_DELAYS_MS[step];
    if (delay === undefined) {
      this.state = "idle";
      return;
    }
    const run = (): void => {
      void this.deps.probe().then((reading) => {
        if (reading === "restarting") this.enterRestarting();
        else this.confirm(step + 1);
      });
    };
    if (delay === 0) run();
    else this.deps.schedule(run, delay);
  }

  private enterRestarting(): void {
    this.state = "restarting";
    for (const listener of this.listeners) listener();
    this.poll();
  }

  private poll(): void {
    this.deps.schedule(
      () => {
        void this.deps.probe().then((reading) => {
          if (reading === "up") this.deps.reload();
          else this.poll();
        });
      },
      RESTART_POLL_MS + this.deps.jitter() * RESTART_POLL_JITTER_MS,
    );
  }
}
