import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { RATE_LIMITS } from "@/constants/rateLimits";
import {
  answered,
  context,
  freshRequestState,
  getFrom,
  publicWorld,
  refusal,
} from "@/features/scheduling/publicRoutes.test-helpers";
import { seam } from "@/features/scheduling/publicSeam.test-helpers";
import { newToken } from "@/features/scheduling/token";
import { GET } from "./route";

vi.mock("@/db/client", async () =>
  (await import("@/features/scheduling/publicSeam.test-helpers")).dbModule(),
);
vi.mock("@/features/scheduling/google/access", async () =>
  (await import("@/features/scheduling/publicSeam.test-helpers")).accessModule(),
);

const PER_IP = RATE_LIMITS.bookingSlotsIp.limit;
const PER_LINK = RATE_LIMITS.bookingSlotsLink.limit;

let world: Awaited<ReturnType<typeof publicWorld>>;
beforeAll(async () => {
  world = await publicWorld();
});
afterAll(async () => {
  await world.close();
});
beforeEach(() => {
  seam.db = world.db;
  freshRequestState();
});

const statusFrom = async (ip: string, token: string) =>
  (await GET(getFrom(ip), context(token))).status;
const distinctIp = (i: number) => `10.1.${Math.floor(i / 250)}.${i % 250}`;

describe("slot request limits", () => {
  test("refuses the 61st request from one address with retry-after", async () => {
    expect([PER_IP, PER_LINK]).toEqual([60, 300]);
    for (let i = 0; i < PER_IP; i++) expect(await statusFrom("10.0.0.1", newToken())).toBe(404);
    const response = await GET(getFrom("10.0.0.1"), context(newToken()));
    expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
    const res = await answered(response);
    expect(res.status).toBe(429);
    expect(res.body).toEqual(refusal(ERROR_IDS.SCHED_RATE_LIMITED));
    expect(await statusFrom("10.0.0.2", newToken())).toBe(404);
  });

  test("refuses the 301st request on one link, not counting those stopped by address", async () => {
    const token = newToken();
    for (let i = 0; i < PER_IP; i++) await statusFrom("10.0.0.1", token);
    for (let i = 0; i < PER_IP; i++) expect(await statusFrom("10.0.0.1", token)).toBe(429);
    for (let i = PER_IP; i < PER_LINK; i++) {
      expect(await statusFrom(distinctIp(i), token)).toBe(404);
    }
    const response = await GET(getFrom("10.9.9.9"), context(token));
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).not.toBeNull();
  });

  test("never reads the database or keeps a limit for a malformed token", async () => {
    seam.db = new Proxy(
      {},
      {
        get: () => {
          throw new TypeError("database touched");
        },
      },
    );
    for (const token of ["short", "a".repeat(42), "a".repeat(44), `${"a".repeat(42)}=`]) {
      expect(await statusFrom("10.0.0.3", token)).toBe(404);
    }
    for (let i = 0; i <= PER_LINK; i++) expect(await statusFrom(distinctIp(i), "bad")).toBe(404);
  });

  test("answers 500 and logs only the class of an unexpected failure", async () => {
    const secret = "jane@example.com";
    seam.db = {
      select: () => {
        throw new TypeError(`failed for ${secret}`);
      },
    };
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await answered(await GET(getFrom("10.0.0.4"), context(newToken())));
    const logged = JSON.stringify(log.mock.calls);
    log.mockRestore();
    expect(res.status).toBe(500);
    expect(res.body).toEqual(refusal(ERROR_IDS.SCHED_UNAVAILABLE));
    expect(logged).toContain("TypeError");
    expect(logged).toContain("slots");
    expect(logged).not.toContain(secret);
  });
});
