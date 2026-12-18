import { afterEach, expect, test, vi } from "vitest";
import { RATE_LIMITED_SYNC_DELAY_SECONDS } from "@/constants/email";
import { AppError } from "@/constants/errorIds";
import { err, ok } from "@/types/result";
import { finishSyncTick, runSyncTick, type SyncTickDeps } from "./workerJobs";

type Send = (
  queue: string,
  data: { accountId: string },
  options: Record<string, unknown>,
) => Promise<string | null>;

function boss(): { send: ReturnType<typeof vi.fn<Send>> } {
  return { send: vi.fn<Send>(() => Promise.resolve("job-1")) };
}

function deps(over: Partial<SyncTickDeps> = {}): SyncTickDeps {
  return {
    pendingTicks: () => Promise.resolve(0),
    isPaused: () => Promise.resolve(false),
    pauseRefused: () => Promise.resolve(false),
    ...over,
  };
}

const refused = err(new AppError("E_GMAIL_001", "gmail call failed", { status: 429 }));
const forbidden = err(new AppError("E_GMAIL_001", "gmail call failed", { status: 403 }));

afterEach(() => vi.restoreAllMocks());

test("a refusal inside the pause window backs off exactly as before", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const b = boss();
  expect(await finishSyncTick(b, "acc-1", refused, deps())).toBe(false);
  expect(b.send.mock.calls[0]?.[2]).toEqual(
    expect.objectContaining({ startAfter: RATE_LIMITED_SYNC_DELAY_SECONDS }),
  );
});

test("a refusal that pauses the mailbox schedules nothing and does not throw", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const b = boss();
  const pauseRefused = vi.fn(() => Promise.resolve(true));
  expect(await finishSyncTick(b, "acc-1", refused, deps({ pauseRefused }))).toBe(false);
  expect(pauseRefused).toHaveBeenCalledWith("acc-1", refused.error);
  expect(b.send).not.toHaveBeenCalled();
});

test("a pausing 403 does not throw either, so pg-boss leaves no retry behind", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const b = boss();
  const outcome = finishSyncTick(
    b,
    "acc-1",
    forbidden,
    deps({ pauseRefused: () => Promise.resolve(true) }),
  );
  await expect(outcome).resolves.toBe(false);
  expect(b.send).not.toHaveBeenCalled();
});

test("a successful tick asks nothing about pausing", async () => {
  const pauseRefused = vi.fn(() => Promise.resolve(true));
  const b = boss();
  expect(await finishSyncTick(b, "acc-1", ok({ applied: 1 }), deps({ pauseRefused }))).toBe(true);
  expect(pauseRefused).not.toHaveBeenCalled();
  expect(b.send).toHaveBeenCalledTimes(1);
});

test("a tick for a paused mailbox never calls Google and queues no follow-up", async () => {
  const b = boss();
  const sync = vi.fn(() => Promise.resolve(ok({ applied: 0 })));
  const proceed = await runSyncTick(
    b,
    "acc-1",
    sync,
    deps({ isPaused: () => Promise.resolve(true) }),
  );
  expect(proceed).toBe(false);
  expect(sync).not.toHaveBeenCalled();
  expect(b.send).not.toHaveBeenCalled();
});

test("a tick for a mailbox that is not paused syncs and queues the next tick", async () => {
  const b = boss();
  const sync = vi.fn(() => Promise.resolve(ok({ applied: 0 })));
  expect(await runSyncTick(b, "acc-1", sync, deps())).toBe(true);
  expect(sync).toHaveBeenCalledTimes(1);
  expect(b.send).toHaveBeenCalledTimes(1);
});
