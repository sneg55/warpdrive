import { z } from "zod";
import { protectedProcedure, router } from "@/server/trpc/trpc";
import { countMailLabelThreads, listMailLabels } from "./mailLabelsRepo";

const QUERY_TIMEOUT_MS = 10_000;

export const mailLabelsRouter = router({
  list: protectedProcedure.query(({ ctx }) =>
    listMailLabels(ctx.db, AbortSignal.timeout(QUERY_TIMEOUT_MS)),
  ),
  usage: protectedProcedure.input(z.object({ id: z.uuid() })).query(async ({ ctx, input }) => ({
    threads: await countMailLabelThreads(ctx.db, input.id, AbortSignal.timeout(QUERY_TIMEOUT_MS)),
  })),
});
