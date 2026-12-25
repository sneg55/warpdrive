import { afterEach, describe, expect, it, vi } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { err, ok } from "@/types/result";
import { createFakeCalendar } from "../calendarFake.test-helpers";
import type { Interval } from "../slots";
import { createGoogleBusy } from "./busy";
import type { ResolveCalendar } from "./client";

const signal = new AbortController().signal;
const at = (time: string) => new Date(`2027-01-04T${time}:00.000Z`);
const range: Interval = { start: at("09:00"), end: at("17:00") };
const meeting: Interval = { start: at("10:00"), end: at("11:00") };

function setup(options: { maxEntries?: number } = {}) {
  const calendar = createFakeCalendar();
  calendar.busy.push(meeting);
  let now = 1_000_000;
  const resolve: ResolveCalendar = () => Promise.resolve(ok(calendar));
  const busy = createGoogleBusy({ now: () => now, ...options });
  const ask = (extra: Partial<{ hostId: string; range: Interval; fresh: boolean }> = {}) =>
    busy(resolve, { hostId: "host-1", range, fresh: false, ...extra }, signal);
  const advance = (ms: number) => {
    now += ms;
  };
  return { calendar, ask, advance };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("googleBusy cache", () => {
  it("asks once for a second browse inside 60 seconds and again after", async () => {
    const { calendar, ask, advance } = setup();
    await ask();
    advance(59_999);
    expect(await ask()).toEqual({ ok: true, value: [meeting] });
    expect(calendar.calls).toEqual(["freeBusy"]);
    advance(1);
    await ask();
    expect(calendar.calls).toEqual(["freeBusy", "freeBusy"]);
  });

  it("always asks when fresh, and what it learns serves the next browse", async () => {
    const { calendar, ask } = setup();
    await ask();
    calendar.busy.length = 0;
    expect(await ask({ fresh: true })).toEqual({ ok: true, value: [] });
    expect(await ask()).toEqual({ ok: true, value: [] });
    expect(calendar.calls).toHaveLength(2);
  });

  it("does not cache a failure", async () => {
    const { calendar, ask } = setup();
    calendar.failNext("freeBusy", new AppError(ERROR_IDS.SCHED_CALENDAR_DENIED, "denied"));
    expect(await ask()).toMatchObject({
      ok: false,
      error: { id: ERROR_IDS.SCHED_CALENDAR_DENIED },
    });
    expect(await ask()).toEqual({ ok: true, value: [meeting] });
  });

  it("keeps hosts and ranges apart", async () => {
    const { calendar, ask } = setup();
    await ask();
    await ask({ hostId: "host-2" });
    await ask({ range: { start: range.start, end: at("18:00") } });
    expect(calendar.calls).toHaveLength(3);
  });

  it("drops the oldest entry once full", async () => {
    const { calendar, ask } = setup({ maxEntries: 2 });
    await ask({ hostId: "a" });
    await ask({ hostId: "b" });
    await ask({ hostId: "c" });
    await ask({ hostId: "c" });
    expect(calendar.calls).toHaveLength(3);
    await ask({ hostId: "a" });
    expect(calendar.calls).toHaveLength(4);
  });

  it("is not changed by a caller editing the answer", async () => {
    const { ask } = setup();
    const first = await ask();
    if (first.ok) first.value.length = 0;
    expect(await ask()).toEqual({ ok: true, value: [meeting] });
  });

  it("passes a resolve failure through", async () => {
    const error = new AppError(ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED, "not connected");
    const r = await createGoogleBusy()(
      () => Promise.resolve(err(error)),
      { hostId: "host-1", range, fresh: false },
      signal,
    );
    expect(r).toEqual({ ok: false, error });
  });
});

describe("googleBusy time limit", () => {
  const never = <T>() => new Promise<T>(() => {});
  const stuckResolve: ResolveCalendar = () => never();
  const stuckQuery: ResolveCalendar = () =>
    Promise.resolve(ok({ ...createFakeCalendar(), freeBusy: () => never() }));
  const slowResolveThenStuckQuery: ResolveCalendar = async () => {
    await new Promise((done) => setTimeout(done, 3_000));
    return stuckQuery("host-1", signal);
  };

  it.each([
    ["the token refresh", stuckResolve],
    ["the query", stuckQuery],
    ["both together", slowResolveThenStuckQuery],
  ])("fails as unavailable after 5 seconds spent on %s", async (_label, resolve) => {
    vi.useFakeTimers();
    let settled = false;
    const pending = createGoogleBusy()(
      resolve,
      { hostId: "host-1", range, fresh: true },
      signal,
    ).finally(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(4_999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toMatchObject({
      ok: false,
      error: { id: ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE },
    });
  });

  it("aborts the signal it handed down when the limit passes", async () => {
    vi.useFakeTimers();
    let handed: AbortSignal | undefined;
    const pending = createGoogleBusy()(
      (_hostId, s) => {
        handed = s;
        return never();
      },
      { hostId: "host-1", range, fresh: true },
      signal,
    );
    await vi.advanceTimersByTimeAsync(5_000);
    await pending;
    expect(handed?.aborted).toBe(true);
  });

  it("rethrows when the caller aborts", async () => {
    const controller = new AbortController();
    const pending = createGoogleBusy()(
      stuckQuery,
      { hostId: "host-1", range, fresh: true },
      controller.signal,
    );
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  });
});
