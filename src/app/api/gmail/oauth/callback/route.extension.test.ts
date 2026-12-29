import { NextRequest, NextResponse } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import type { GoogleCallback } from "@/types/extensionGoogle";

const harness = vi.hoisted(() => ({ session: null as { userId: string } | null }));
const handle = vi.hoisted(() => vi.fn<GoogleCallback["handle"]>());
vi.mock("next/headers", () => ({
  cookies: () => Promise.resolve({ get: () => undefined, delete: () => undefined }),
}));
vi.mock("@/server/trpc/context", () => ({
  createContext: () => Promise.resolve({ session: harness.session, db: { name: "db" } }),
}));
vi.mock("@/extensions/server/googleCallbacks", () => ({
  googleCallbacks: [{ statePrefix: "gadgets.", handle }],
}));

import { GET } from "./route";

const callback = (state: string): NextRequest =>
  new NextRequest(`https://crm.example.com/api/gmail/oauth/callback?code=c&state=${state}`);
const location = async (state: string) =>
  (await GET(callback(state))).headers.get("location") ?? "";

beforeEach(() => {
  handle.mockReset();
  handle.mockResolvedValue(NextResponse.redirect("https://crm.example.com/gadgets"));
  harness.session = { userId: "u1" };
});

it("hands a sign-in the extension started to the extension, with the session it runs under", async () => {
  expect(await location("gadgets.123")).toBe("https://crm.example.com/gadgets");
  expect(handle.mock.calls[0]?.[1]).toEqual({ db: { name: "db" }, session: harness.session });
  expect(handle.mock.calls[0]?.[2]).toBeInstanceOf(AbortSignal);
});

it("keeps every other sign-in away from the extension", async () => {
  expect(await location("team.123")).toContain("/inbox?connect=error");
  expect(handle).not.toHaveBeenCalled();
});

it("sends a visitor without a session to login, even for an extension's sign-in", async () => {
  harness.session = null;
  expect(await location("gadgets.123")).toMatch(/\/login$/);
  expect(handle).not.toHaveBeenCalled();
});
