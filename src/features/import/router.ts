import { z } from "zod";
import { CREATE_FIELD_OPTION_LIMIT } from "@/constants/importCreateField";
import { can } from "@/features/permissions/can";
import { permDenied } from "@/features/permissions/denial";
import { trpcDenied } from "@/server/trpc/errorShape";
import { protectedProcedure, router } from "@/server/trpc/trpc";
import { unwrap } from "@/server/unwrap";
import { getBatch, listRows } from "./batch";
import { distinctColumnValues } from "./columnValues";
import { toImportActor } from "./importActor";
import { getBatchResult, listBatches } from "./results";

const importProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (!can(ctx.actor, "data.import")) {
    throw trpcDenied("FORBIDDEN", permDenied(ctx.actor, "data.import"));
  }
  return next();
});

const COLUMN_VALUES_TIMEOUT_MS = 10_000;

function withRequestSignal(request: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  return request === undefined ? timeout : AbortSignal.any([request, timeout]);
}

const createFieldProcedure = importProcedure.use(({ ctx, next }) => {
  if (!can(ctx.actor, "metadata.manage")) {
    throw trpcDenied("FORBIDDEN", permDenied(ctx.actor, "metadata.manage"));
  }
  return next();
});

export const importRouter = router({
  listBatches: importProcedure.query(({ ctx }) =>
    unwrap(listBatches(ctx.db, toImportActor(ctx.actor), AbortSignal.timeout(10_000))),
  ),

  getResult: importProcedure
    .input(z.object({ batchId: z.string().uuid() }))
    .query(({ ctx, input }) =>
      unwrap(
        getBatchResult(
          ctx.db,
          toImportActor(ctx.actor),
          input.batchId,
          AbortSignal.timeout(10_000),
        ),
      ),
    ),

  getBatch: importProcedure
    .input(z.object({ batchId: z.string().uuid() }))
    .query(({ ctx, input }) =>
      unwrap(
        getBatch(ctx.db, toImportActor(ctx.actor), input.batchId, AbortSignal.timeout(10_000)),
      ),
    ),

  listRows: importProcedure
    .input(z.object({ batchId: z.string().uuid() }))
    .query(({ ctx, input }) =>
      unwrap(
        listRows(ctx.db, toImportActor(ctx.actor), input.batchId, AbortSignal.timeout(10_000)),
      ),
    ),

  columnValues: createFieldProcedure
    .input(
      z.object({
        batchId: z.string().uuid(),
        header: z.string().min(1),
        splitMultiOption: z.boolean(),
      }),
    )
    .query(({ ctx, input, signal }) =>
      unwrap(
        distinctColumnValues(
          ctx.db,
          toImportActor(ctx.actor),
          { ...input, limit: CREATE_FIELD_OPTION_LIMIT },
          withRequestSignal(signal, COLUMN_VALUES_TIMEOUT_MS),
        ),
      ),
    ),
});
