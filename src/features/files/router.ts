import { z } from "zod";
import { FILE_ENTITY_TYPE } from "@/constants/fileEntityTypes";
import { reasonDenied } from "@/features/permissions/denial";
import { trpcDenied } from "@/server/trpc/errorShape";
import { protectedProcedure, router } from "@/server/trpc/trpc";
import { canActorAccessParent } from "./fileAuthz";
import { listFilesForEntity } from "./listFilesForEntity";

const listInput = z.object({
  entityType: z.enum(FILE_ENTITY_TYPE),
  entityId: z.string().uuid(),
});

export const filesRouter = router({
  listForEntity: protectedProcedure.input(listInput).query(async ({ ctx, input }) => {
    const signal = AbortSignal.timeout(10_000);
    const allowed = await canActorAccessParent(
      ctx.db,
      ctx.actor,
      input.entityType,
      input.entityId,
      signal,
    );
    if (!allowed) {
      throw trpcDenied("NOT_FOUND", reasonDenied("linked_record"));
    }
    return listFilesForEntity(ctx.db, input.entityType, input.entityId, signal);
  }),
});
