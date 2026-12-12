import { expect, it, vi } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { err, ok } from "@/types/result";
import { findBackfillPage } from "./imapBackfill";

function searchFrom(uids: number[]) {
  const calls: [number, number][] = [];
  const search = vi.fn((low: number, high: number) => {
    calls.push([low, high]);
    return Promise.resolve(ok(uids.filter((uid) => uid >= low && uid <= high)));
  });
  return { calls, search };
}

const pageArgs = {
  token: "1000",
  uidNext: 1001,
  pageSize: 50,
  initialSpan: 200,
};

it("takes a dense page from one bounded UID range", async () => {
  const uids = Array.from({ length: 70 }, (_, i) => 1000 - i);
  const { calls, search } = searchFrom(uids);

  const result = await findBackfillPage({ ...pageArgs, search });

  expect(result).toEqual(ok(Array.from({ length: 50 }, (_, i) => 1000 - i)));
  expect(calls).toEqual([[801, 1000]]);
});

it("widens downward over sparse UID ranges without searching the whole window", async () => {
  const uids = [10, 11, 12, 13, 14, 500, 501, 502, 503, 504];
  const { calls, search } = searchFrom(uids);

  const result = await findBackfillPage({ ...pageArgs, search });

  expect(result).toEqual(ok([504, 503, 502, 501, 500, 14, 13, 12, 11, 10]));
  expect(calls).toEqual([
    [801, 1000],
    [401, 800],
    [1, 400],
  ]);
});

it("starts below the live UIDNEXT when no page token exists", async () => {
  const { calls, search } = searchFrom([]);

  await findBackfillPage({ ...pageArgs, token: null, uidNext: 1000, search });

  expect(calls[0]).toEqual([800, 999]);
});

it("returns no page when the window below the token is empty", async () => {
  const { search } = searchFrom([]);
  expect(await findBackfillPage({ ...pageArgs, search })).toEqual(ok([]));
});

it("propagates a bounded search failure", async () => {
  const search = vi.fn(() =>
    Promise.resolve(err(new AppError(ERROR_IDS.IMAP_SEARCH_FAILED, "refused", {}))),
  );
  const result = await findBackfillPage({ ...pageArgs, search });
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_015");
  expect(search).toHaveBeenCalledTimes(1);
});
