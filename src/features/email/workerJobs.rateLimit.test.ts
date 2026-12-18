import { afterEach, expect, test, vi } from "vitest";
import { RATE_LIMITED_SYNC_DELAY_SECONDS, SYNC_CADENCE_SECONDS } from "@/constants/email";
import { AppError } from "@/constants/errorIds";
import { PGBOSS_QUEUE_EMAIL_SYNC } from "@/constants/jobNames";
import { err, ok } from "@/types/result";
import { finishSyncTick } from "./workerJobs";

type Send = (
  queue: string,
  data: { accountId: string },
  options: Record<string, unknown>,
) => Promise<string | null>;

function boss(): { send: ReturnType<typeof vi.fn<Send>> } {
  return { send: vi.fn<Send>(() => Promise.resolve("job-1")) };
}
const noPending = {
  pendingTicks: () => Promise.resolve(0),
  isPaused: () => Promise.resolve(false),
  pauseRefused: () => Promise.resolve(false),
};

function gmail(context: Record<string, unknown>, id: "E_GMAIL_001" | "E_SYNC_001" = "E_GMAIL_001") {
  return err(new AppError(id, "gmail call failed", context));
}

afterEach(() => vi.restoreAllMocks());

test("a successful tick schedules the next one at the normal cadence", async () => {
  const b = boss();
  expect(await finishSyncTick(b, "acc-1", ok({ applied: 0 }), noPending)).toBe(true);
  expect(b.send.mock.calls[0]?.[2]).toEqual(
    expect.objectContaining({ startAfter: SYNC_CADENCE_SECONDS }),
  );
});

test("a Gmail 429 without Retry-After defers the next tick by the rate-limited delay and does not throw", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const b = boss();
  const proceed = await finishSyncTick(b, "acc-1", gmail({ status: 429 }), noPending);
  expect(proceed).toBe(false);
  expect(b.send).toHaveBeenCalledWith(
    PGBOSS_QUEUE_EMAIL_SYNC,
    { accountId: "acc-1" },
    expect.objectContaining({ startAfter: RATE_LIMITED_SYNC_DELAY_SECONDS }),
  );
});

test("a Gmail 429 uses Retry-After when it is given", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const b = boss();
  await finishSyncTick(b, "acc-1", gmail({ status: 429, retryAfterSeconds: 1800 }), noPending);
  expect(b.send.mock.calls[0]?.[2]).toEqual(expect.objectContaining({ startAfter: 1800 }));
});

test("a Retry-After shorter than the cadence still waits at least the cadence", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const b = boss();
  await finishSyncTick(b, "acc-1", gmail({ status: 429, retryAfterSeconds: 5 }), noPending);
  expect(b.send.mock.calls[0]?.[2]).toEqual(
    expect.objectContaining({ startAfter: SYNC_CADENCE_SECONDS }),
  );
});

test("a Gmail 429 is still logged", async () => {
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  await finishSyncTick(
    boss(),
    "acc-1",
    gmail({ status: 429, reason: "rateLimitExceeded" }),
    noPending,
  );
  expect(spy).toHaveBeenCalledWith(
    "[email.sync] failed",
    expect.objectContaining({ accountId: "acc-1", status: 429, reason: "rateLimitExceeded" }),
  );
});

test("a non-429 failure still throws and schedules at the normal cadence", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const b = boss();
  await expect(finishSyncTick(b, "acc-1", gmail({ status: 500 }), noPending)).rejects.toMatchObject(
    {
      id: "E_GMAIL_001",
    },
  );
  expect(b.send.mock.calls[0]?.[2]).toEqual(
    expect.objectContaining({ startAfter: SYNC_CADENCE_SECONDS }),
  );
});

test("a 429 from something other than Gmail still throws", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await expect(
    finishSyncTick(boss(), "acc-1", gmail({ status: 429 }, "E_SYNC_001"), noPending),
  ).rejects.toMatchObject({ id: "E_SYNC_001" });
});
