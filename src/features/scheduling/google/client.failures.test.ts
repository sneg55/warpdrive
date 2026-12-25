import { afterEach, describe, expect, it, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { createGoogleCalendarClient } from "./client";
import { body, event, range, reply } from "./clientTestStubs";
import { neverExisted } from "./failures";

const signal = new AbortController().signal;
const client = createGoogleCalendarClient("secret-token");
const listed = (reason: string) => ({ error: { errors: [{ reason }] } });
const detailed = (reason: string) => ({
  error: { errors: [{ reason: "forbidden" }], details: [{ reason }] },
});
const gone = { ok: false, error: { id: ERROR_IDS.SCHED_EVENT_GONE } };
const unavailable = { ok: false, error: { id: ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE } };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Google failures", () => {
  it.each([
    [403, listed("insufficientPermissions"), "SCHED_CALENDAR_DENIED"],
    [403, detailed("ACCESS_TOKEN_SCOPE_INSUFFICIENT"), "SCHED_CALENDAR_DENIED"],
    [403, listed("accessNotConfigured"), "SCHED_CALENDAR_API_DISABLED"],
    [403, detailed("SERVICE_DISABLED"), "SCHED_CALENDAR_API_DISABLED"],
    [403, listed("rateLimitExceeded"), "SCHED_CALENDAR_UNAVAILABLE"],
    [403, listed("userRateLimitExceeded"), "SCHED_CALENDAR_UNAVAILABLE"],
    [403, listed("quotaExceeded"), "SCHED_CALENDAR_UNAVAILABLE"],
    [403, detailed("RATE_LIMIT_EXCEEDED"), "SCHED_CALENDAR_UNAVAILABLE"],
    [403, detailed("RESOURCE_EXHAUSTED"), "SCHED_CALENDAR_UNAVAILABLE"],
    [403, { error: { status: "RESOURCE_EXHAUSTED" } }, "SCHED_CALENDAR_UNAVAILABLE"],
    [400, listed("invalid"), "SCHED_CALENDAR_DENIED"],
    [401, listed("authError"), "SCHED_CALENDAR_UNAVAILABLE"],
    [429, {}, "SCHED_CALENDAR_UNAVAILABLE"],
    [500, {}, "SCHED_CALENDAR_UNAVAILABLE"],
    [503, "not an object", "SCHED_CALENDAR_UNAVAILABLE"],
    [409, listed("duplicate"), "SCHED_EVENT_EXISTS"],
  ] as const)("insert maps %i %j to %s", async (status, payload, name) => {
    reply(status, payload);
    const r = await client.insert("ev1", body, signal);
    expect(r).toMatchObject({ ok: false, error: { id: ERROR_IDS[name], context: { status } } });
  });

  it.each([404, 410])("get, patch and remove report %i as a gone event", async (status) => {
    reply(status, listed("notFound"));
    expect(await client.get("ev1", signal)).toMatchObject(gone);
    reply(status, listed("notFound"));
    expect(await client.patch("ev1", body, signal)).toMatchObject(gone);
    reply(status, listed("notFound"));
    expect(await client.remove("ev1", signal)).toMatchObject(gone);
  });

  it.each([
    [404, listed("notFound"), true],
    [410, listed("deleted"), false],
    [200, event({ status: "cancelled" }), false],
    [503, {}, false],
  ])("tells an event Google never had from a deleted one: %i %j", async (status, payload, never) => {
    reply(status, payload);
    const r = await client.get("ev1", signal);
    expect(!r.ok && neverExisted(r.error)).toBe(never);
  });

  it.each([
    "get",
    "insert",
    "patch",
  ] as const)("%s reports a cancelled event as gone", async (m) => {
    reply(200, event({ status: "cancelled" }));
    const r = m === "get" ? await client.get("ev1", signal) : await client[m]("ev1", body, signal);
    expect(r).toMatchObject(gone);
  });

  it.each([{ id: 7 }, undefined])("treats an unreadable 200 (%j) as unavailable", async (p) => {
    reply(200, p);
    expect(await client.get("ev1", signal)).toMatchObject(unavailable);
  });

  it("treats a network error as unavailable", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("fetch failed")));
    expect(await client.freeBusy(range, signal)).toMatchObject(unavailable);
  });

  it("rethrows the caller's abort", async () => {
    const controller = new AbortController();
    vi.stubGlobal("fetch", () => {
      controller.abort();
      return Promise.reject(new DOMException("aborted", "AbortError"));
    });
    await expect(client.get("ev1", controller.signal)).rejects.toThrow("aborted");
  });

  it("keeps only status and reason in the error", async () => {
    reply(403, {
      error: { message: "jane@example.com secret-token", errors: [{ reason: "forbidden" }] },
    });
    const r = await client.insert("ev1", body, signal);
    expect(r).toMatchObject({ ok: false });
    expect(Reflect.get(Reflect.get(r, "error") as object, "context")).toEqual({
      status: 403,
      reason: "forbidden",
    });
    expect(JSON.stringify(r)).not.toMatch(/jane|secret-token/);
  });
});
