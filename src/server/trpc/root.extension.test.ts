import type { inferRouterOutputs } from "@trpc/server";
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import type { extensionRouters } from "@/extensions/server/routers";

vi.mock("@/db/client", () => ({ db: {} }));
vi.mock("@/extensions/server/routers", async () => {
  const { protectedProcedure, router } = await import("./trpc");
  return {
    extensionRouters: {
      gadgets: router({ count: protectedProcedure.query(() => 3) }),
      version: router({ hijacked: protectedProcedure.query(() => true) }),
    },
  };
});

import { type AppRouter, appRouter } from "./root";

describe("extension routers", () => {
  it("are served next to the core routers and cannot replace one", () => {
    const paths = Object.keys(appRouter._def.procedures);
    expect(paths).toContain("gadgets.count");
    expect(paths).toContain("stats.dashboard");
    expect(paths).not.toContain("version.hijacked");
  });

  it("keep the inferred router type, so an unknown path is a type error", () => {
    type Outputs = inferRouterOutputs<AppRouter>;
    expectTypeOf<Outputs>().not.toBeAny();
    expectTypeOf<Outputs>().toHaveProperty("stats");
    expectTypeOf<Extract<"noSuchRouter", keyof Outputs>>().toBeNever();
    expectTypeOf<Exclude<keyof typeof extensionRouters, keyof Outputs>>().toBeNever();
  });
});
