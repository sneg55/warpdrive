import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PermissionFlagKey } from "@/constants/permissionFlags";

const mocks = vi.hoisted(() => ({ createContext: vi.fn(), listLeadsForExport: vi.fn() }));
vi.mock("@/db/client", () => ({ db: {} }));
vi.mock("@/server/trpc/context", () => ({ createContext: mocks.createContext }));
vi.mock("@/features/leads/leadRepo", () => ({ listLeadsForExport: mocks.listLeadsForExport }));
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
});
