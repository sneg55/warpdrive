import { NextRequest } from "next/server";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { auditEvents, organizations } from "@/db/schema";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb } from "@/test/db";

const seam = vi.hoisted(() => ({ db: null as unknown, actor: null as unknown }));
vi.mock("@/db/client", () => ({
  get db() {
    return seam.db;
  },
}));
vi.mock("@/server/trpc/context", () => ({
  createContext: () => Promise.resolve({ actor: seam.actor }),
}));

import { GET } from "./route";

let ctx: Awaited<ReturnType<typeof makeTestDb>>;
beforeAll(async () => {
  ctx = await makeTestDb();
  seam.db = ctx.db;
});
afterAll(async () => {
  await ctx.close();
});

const download = (entity: string) =>
  GET(new NextRequest(`https://app.example.com/settings/export/${entity}`), {
    params: Promise.resolve({ entity }),
  });

it("records who exported what, and sends the file", async () => {
  const user = await seedUser(ctx.db);
  await ctx.db
    .insert(organizations)
    .values({ name: "Acme", ownerId: user.id, visibilityLevel: "all" });
  seam.actor = {
    id: user.id,
    type: "regular",
    isActive: true,
    groupIds: new Set(),
    flags: new Set(["data.export"]),
  };

  const res = await download("organizations");

  expect(res.status).toBe(200);
  expect(await res.text()).toContain("Acme");
  expect(await ctx.db.select().from(auditEvents)).toMatchObject([
    {
      actorId: user.id,
      action: "data.exported",
      targetType: "settings",
      after: { entity: "organizations" },
    },
  ]);

  seam.actor = { ...(seam.actor as object), flags: new Set() };
  expect((await download("organizations")).status).toBe(403);
  expect(await ctx.db.select().from(auditEvents)).toHaveLength(1);
});
