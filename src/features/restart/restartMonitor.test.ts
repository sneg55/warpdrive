import { describe, expect, it, vi } from "vitest";
import type { HealthReading } from "./healthProbe";
import { RestartMonitor } from "./restartMonitor";

function setup(readings: HealthReading[]) {
  const timers: { ms: number; fn: () => void }[] = [];
  const probe = vi.fn(() => Promise.resolve(readings.shift() ?? "up"));
  const reload = vi.fn();
  const monitor = new RestartMonitor({
    probe,
    reload,
    schedule: (fn, ms) => {
      timers.push({ fn, ms });
    },
    jitter: () => 0,
  });
  const runNextTimer = (): number => {
    const next = timers.shift();
    if (next === undefined) throw new Error("no timer scheduled");
    next.fn();
    return next.ms;
  };
  const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
  return { monitor, probe, reload, timers, runNextTimer, settle };
}

describe("RestartMonitor", () => {
  it("stays hidden when the confirming probes find the app up", async () => {
    const t = setup(["up", "up", "up"]);
    t.monitor.reportSuspect();
    await t.settle();
    while (t.timers.length > 0) {
      t.runNextTimer();
      await t.settle();
    }
    expect(t.monitor.isRestarting()).toBe(false);
    expect(t.probe).toHaveBeenCalledTimes(3);
  });

  it("shows the notice when a probe in the confirm window finds the proxy answering for a stopped app", async () => {
    const t = setup(["up", "restarting"]);
    t.monitor.reportSuspect();
    await t.settle();
    expect(t.monitor.isRestarting()).toBe(false);
    t.runNextTimer();
    await t.settle();
    expect(t.monitor.isRestarting()).toBe(true);
  });

  it("never shows the notice while the browser itself is offline", async () => {
    const t = setup(["unreachable", "unreachable", "unreachable"]);
    t.monitor.reportSuspect();
    await t.settle();
    while (t.timers.length > 0) {
      t.runNextTimer();
      await t.settle();
    }
    expect(t.monitor.isRestarting()).toBe(false);
  });

  it("starts one confirm window however many failures arrive at once", async () => {
    const t = setup(["up"]);
    t.monitor.reportSuspect();
    t.monitor.reportSuspect();
    t.monitor.reportSuspect();
    await t.settle();
    expect(t.probe).toHaveBeenCalledTimes(1);
  });

  it("reloads the page once the app answers again", async () => {
    const t = setup(["restarting", "restarting", "up"]);
    t.monitor.reportSuspect();
    await t.settle();
    t.runNextTimer();
    await t.settle();
    expect(t.reload).not.toHaveBeenCalled();
    t.runNextTimer();
    await t.settle();
    expect(t.reload).toHaveBeenCalledTimes(1);
  });

  it("polls slowly enough that several tabs on one address stay under the health rate limit", async () => {
    const t = setup(["restarting", "restarting"]);
    t.monitor.reportSuspect();
    await t.settle();
    expect(t.runNextTimer()).toBeGreaterThanOrEqual(5_000);
  });

  it("tells subscribers when the notice appears", async () => {
    const t = setup(["restarting"]);
    const listener = vi.fn();
    t.monitor.subscribe(listener);
    t.monitor.reportSuspect();
    await t.settle();
    expect(listener).toHaveBeenCalled();
  });
});
