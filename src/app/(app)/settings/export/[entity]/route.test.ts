import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EXPORT_ENTITIES } from "@/constants/exportEntities";

const mocks = vi.hoisted(() => ({
  createContext: vi.fn(),
  exportCsvStream: vi.fn(),
  recordAudit: vi.fn(),
}));
vi.mock("@/db/client", () => ({ db: {} }));
vi.mock("@/server/trpc/context", () => ({ createContext: mocks.createContext }));
vi.mock("@/features/export/exportCsv", () => ({ exportCsvStream: mocks.exportCsvStream }));
vi.mock("@/features/identity/audit", () => ({ recordAudit: mocks.recordAudit }));

import { GET } from "./route";

const ACTOR_ID = "00000000-0000-0000-0000-000000000001";

function signInWith(flags: string[], isActive = true): void {
  mocks.createContext.mockResolvedValue({
    actor: {
      id: ACTOR_ID,
      type: "regular",
      isActive,
      groupIds: new Set(),
      flags: new Set(flags),
    },
  });
}

const get = (entity: string) =>
  GET(new NextRequest(`https://app.example.com/settings/export/${entity}`), {
    params: Promise.resolve({ entity }),
  });

beforeEach(() => {
  mocks.recordAudit.mockReset();
  mocks.exportCsvStream.mockReset();
  mocks.exportCsvStream.mockImplementation(() => Promise.resolve(new Response("ID\n").body));
});

describe("GET /settings/export/[entity]", () => {
  it.each(EXPORT_ENTITIES)("refuses %s without data.export and reads nothing", async (entity) => {
    signInWith(["data.import", "deal.create"]);
    expect((await get(entity)).status).toBe(403);
    expect(mocks.exportCsvStream).not.toHaveBeenCalled();
    expect(mocks.recordAudit).not.toHaveBeenCalled();
  });

  it("refuses signed-out and deactivated users", async () => {
    mocks.createContext.mockResolvedValue({ actor: null });
    expect((await get("deals")).status).toBe(401);
    signInWith(["data.export"], false);
    expect((await get("deals")).status).toBe(403);
    expect(mocks.exportCsvStream).not.toHaveBeenCalled();
  });

  it("streams the CSV and records who exported what", async () => {
    signInWith(["data.export"]);
    const res = await get("deals");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/csv");
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="deals.csv"');
    expect(await res.text()).toBe("ID\n");
    expect(mocks.recordAudit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        actorId: ACTOR_ID,
        action: "data.exported",
        after: { entity: "deals" },
      }),
      expect.anything(),
    );
  });

  it("returns 404 for anything that is not an export", async () => {
    signInWith(["data.export"]);
    for (const entity of ["users", "toString", "email_accounts"]) {
      expect((await get(entity)).status).toBe(404);
    }
    expect(mocks.exportCsvStream).not.toHaveBeenCalled();
  });

  it("sends no data when the audit record cannot be written", async () => {
    signInWith(["data.export"]);
    mocks.recordAudit.mockRejectedValue(new DOMException("down", "AbortError"));
    expect((await get("deals")).status).toBe(500);
    expect(mocks.exportCsvStream).not.toHaveBeenCalled();
  });
});
