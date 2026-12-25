import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PermissionFlagKey } from "@/constants/permissionFlags";

const mocks = vi.hoisted(() => ({
  createContext: vi.fn(),
  listLeadsForExport: vi.fn(),
  viewerTimeZone: vi.fn(),
}));
vi.mock("@/db/client", () => ({ db: {} }));
vi.mock("@/server/trpc/context", () => ({ createContext: mocks.createContext }));
vi.mock("@/features/leads/leadRepo", () => ({ listLeadsForExport: mocks.listLeadsForExport }));
vi.mock("@/features/identity/viewerTimeZone", () => ({ viewerTimeZone: mocks.viewerTimeZone }));
vi.mock("@/features/settings/readBaseCurrency", () => ({
  readBaseCurrency: () => Promise.resolve("USD"),
}));

import { GET } from "./route";

function signInWith(flags: PermissionFlagKey[]): void {
  mocks.createContext.mockResolvedValue({
    actor: {
      id: "00000000-0000-0000-0000-000000000001",
      type: "regular",
      isActive: true,
      groupIds: new Set(),
      flags: new Set(flags),
    },
  });
}

const request = () =>
  new NextRequest(
    "https://app.example.com/leads/export?filter=inbox&sortField=createdAt&sortDir=desc&columns=title",
  );

beforeEach(() => {
  mocks.listLeadsForExport.mockReset();
  mocks.listLeadsForExport.mockResolvedValue([]);
  mocks.viewerTimeZone.mockReset();
  mocks.viewerTimeZone.mockResolvedValue("Asia/Tokyo");
});

describe("GET /leads/export", () => {
  it("refuses a user without data.export and reads no leads", async () => {
    signInWith(["deal.create"]);
    const res = await GET(request());
    expect(res.status).toBe(403);
    expect(mocks.listLeadsForExport).not.toHaveBeenCalled();
  });

  it("returns the CSV to a user with data.export", async () => {
    signInWith(["data.export"]);
    const res = await GET(request());
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/csv");
  });

  it("filters and prints dates in the resolved viewer zone", async () => {
    signInWith(["data.export"]);
    mocks.listLeadsForExport.mockResolvedValue([{ createdAt: new Date("2026-07-15T20:00:00Z") }]);
    const url = "https://app.example.com/leads/export?filter=inbox&columns=createdAt&timeZone=UTC";
    const res = await GET(new NextRequest(url));
    expect(mocks.viewerTimeZone.mock.calls[0]?.[2]).toBe("UTC");
    expect(mocks.listLeadsForExport.mock.calls[0]?.[4]).toBe("Asia/Tokyo");
    expect(await res.text()).toContain("2026-07-16");
  });
});
