import { NextRequest } from "next/server";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { env } from "@/config/env";
import { CSRF_COOKIE } from "@/features/auth/csrf";
import { SESSION_COOKIE } from "@/features/auth/session";

const logoutCore = vi.hoisted(() => vi.fn());
vi.mock("@/db/client", () => ({ db: {} }));
vi.mock("@/features/auth/logout", () => ({ logoutCore }));

import { GET, POST } from "./route";

const LOGOUT_URL = `${env.BASE_URL}/auth/logout`;

function logoutRequest(headers: Record<string, string>): NextRequest {
  return new NextRequest(LOGOUT_URL, {
    method: "POST",
    headers: { cookie: `${SESSION_COOKIE}=sid-1; ${CSRF_COOKIE}=token-1`, ...headers },
  });
}

beforeEach(() => {
  logoutCore.mockReset();
  logoutCore.mockResolvedValue({ ok: true, value: { userId: "u1" } });
});

describe("logout route", () => {
  test("a POST with the CSRF token revokes the sessions and clears both cookies", async () => {
    const res = await POST(logoutRequest({ "x-csrf-token": "token-1" }));
    expect(res.status).toBe(204);
    expect(logoutCore).toHaveBeenCalledWith(expect.objectContaining({ sid: "sid-1" }));
    expect(res.cookies.get(SESSION_COOKIE)?.value).toBe("");
    expect(res.cookies.get(CSRF_COOKIE)?.value).toBe("");
  });

  test("a POST without the CSRF token leaves the sessions alone", async () => {
    const res = await POST(logoutRequest({}));
    expect(res.status).toBe(403);
    expect(logoutCore).not.toHaveBeenCalled();
    expect(res.cookies.get(SESSION_COOKIE)).toBeUndefined();
  });

  test("a cross-site POST is refused even with the token", async () => {
    const res = await POST(
      logoutRequest({ "x-csrf-token": "token-1", origin: "https://evil.example.com" }),
    );
    expect(res.status).toBe(403);
    expect(logoutCore).not.toHaveBeenCalled();
  });

  test("a GET goes to the app without signing anyone out", () => {
    const res = GET();
    expect(new URL(res.headers.get("location") ?? "").pathname).toBe("/");
    expect(logoutCore).not.toHaveBeenCalled();
    expect(res.cookies.get(SESSION_COOKIE)).toBeUndefined();
  });

  test("a database error still clears the cookies", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    logoutCore.mockRejectedValue(new Error("connection terminated"));
    const res = await POST(logoutRequest({ "x-csrf-token": "token-1" }));
    expect(res.status).toBe(204);
    expect(res.cookies.get(SESSION_COOKIE)?.value).toBe("");
  });
});
