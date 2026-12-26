// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { CSRF_COOKIE } from "@/features/auth/csrf";

const headerStore = new Map<string, string>();
const cookieStore = new Map<string, string>();

vi.mock("next/headers", () => ({
  headers: () => Promise.resolve({ get: (k: string) => headerStore.get(k.toLowerCase()) ?? null }),
  cookies: () =>
    Promise.resolve({
      get: (k: string) => {
        const value = cookieStore.get(k);
        return value === undefined ? undefined : { value };
      },
    }),
}));

vi.mock("@/db/client", () => ({ db: {} }));
vi.mock("@/server/trpc/context", () => ({
  createContext: vi.fn().mockResolvedValue({
    actor: { id: "admin-1", type: "admin", isActive: true, groupIds: new Set<string>() },
    session: null,
    db: {},
  }),
}));

const { bulkChangeOwner } = vi.hoisted(() => ({
  bulkChangeOwner: vi.fn(() => Promise.resolve({ ok: true as const, value: [] })),
}));
vi.mock("./bulkChangeOwner", () => ({ bulkChangeOwner }));

import { bulkOwnerAction } from "./bulkOwnerAction";
import type { BulkOwnerInput } from "./schemas";

const VALID_TOKEN = "csrf-test-token";
const VALID_DEAL_ID = "11111111-1111-4111-8111-111111111111";
const VALID_OWNER_ID = "22222222-2222-4222-8222-222222222222";

function setSameOrigin(): void {
  headerStore.set("origin", "https://app.example.com");
  headerStore.set("sec-fetch-site", "same-origin");
  cookieStore.set(CSRF_COOKIE, VALID_TOKEN);
}

beforeEach(() => {
  headerStore.clear();
  cookieStore.clear();
  vi.clearAllMocks();
});

describe("bulkOwnerAction validation boundary", () => {
  test("rejects a non-uuid deal id without calling bulkChangeOwner", async () => {
    setSameOrigin();
    const r = await bulkOwnerAction(
      { dealIds: ["not-a-uuid"], ownerId: VALID_OWNER_ID },
      VALID_TOKEN,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.id).toBe("E_DEAL_015");
    expect(bulkChangeOwner).not.toHaveBeenCalled();
  });

  test("rejects a non-array dealIds without calling bulkChangeOwner", async () => {
    setSameOrigin();
    const r = await bulkOwnerAction(
      { dealIds: VALID_DEAL_ID, ownerId: VALID_OWNER_ID } as unknown as BulkOwnerInput,
      VALID_TOKEN,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.id).toBe("E_DEAL_015");
    expect(bulkChangeOwner).not.toHaveBeenCalled();
  });

  test("rejects an empty dealIds array without calling bulkChangeOwner", async () => {
    setSameOrigin();
    const r = await bulkOwnerAction({ dealIds: [], ownerId: VALID_OWNER_ID }, VALID_TOKEN);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.id).toBe("E_DEAL_015");
    expect(bulkChangeOwner).not.toHaveBeenCalled();
  });

  test("rejects 501 deal ids without calling bulkChangeOwner", async () => {
    setSameOrigin();
    const r = await bulkOwnerAction(
      { dealIds: Array.from({ length: 501 }, () => VALID_DEAL_ID), ownerId: VALID_OWNER_ID },
      VALID_TOKEN,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.id).toBe("E_DEAL_015");
    expect(bulkChangeOwner).not.toHaveBeenCalled();
  });

  test("rejects an owner id that is not a uuid", async () => {
    setSameOrigin();
    const r = await bulkOwnerAction({ dealIds: [VALID_DEAL_ID], ownerId: "me" }, VALID_TOKEN);
    expect(r).toEqual({ ok: false, error: { id: "E_DEAL_015" } });
    expect(bulkChangeOwner).not.toHaveBeenCalled();
  });

  test("rejects a request without the CSRF token", async () => {
    const r = await bulkOwnerAction({ dealIds: [VALID_DEAL_ID], ownerId: VALID_OWNER_ID });
    expect(r).toEqual({ ok: false, error: { id: ERROR_IDS.AUTH_CSRF } });
    expect(bulkChangeOwner).not.toHaveBeenCalled();
  });

  test("passes valid input through to bulkChangeOwner", async () => {
    setSameOrigin();
    const r = await bulkOwnerAction(
      { dealIds: [VALID_DEAL_ID], ownerId: VALID_OWNER_ID },
      VALID_TOKEN,
    );
    expect(r.ok).toBe(true);
    expect(bulkChangeOwner).toHaveBeenCalledTimes(1);
  });
});
