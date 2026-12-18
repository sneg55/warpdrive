import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { ERROR_IDS } from "@/constants/errorIds";
import type { AppContext } from "./context";
import { denialData } from "./errorShape";

const t = initTRPC.context<AppContext>().create({
  transformer: superjson,
  errorFormatter: ({ shape, error }) => ({
    ...shape,
    data: { ...shape.data, ...denialData(error) },
  }),
});

export const router = t.router;

export const protectedProcedure = t.procedure.use(({ ctx, next }) => {
  if (ctx.actor === null || ctx.session === null) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: ERROR_IDS.AUTH_SESSION_DEAD });
  }
  return next({ ctx: { ...ctx, actor: ctx.actor, session: ctx.session } });
});
