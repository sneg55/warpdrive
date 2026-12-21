import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { ENTITY_TYPES } from "@/constants/entityTypes";
import type { Db } from "@/db/client";
import type { PermSetUser } from "@/features/permissions/effective";
import { protectedProcedure, router } from "@/server/trpc/trpc";
import type { EntityType } from "@/types/entityRef";
import { listChangeLogForViewer } from "./changeLog";
import { listCommentsForEntity } from "./commentsRepo";
import { listNotes } from "./notesRepo";
import { gateParent, toRefActor } from "./parentGate";

const entityInput = z.object({
  entityType: z.enum(ENTITY_TYPES),
  entityId: z.string().uuid(),
});

async function gated(
  db: Db,
  actor: PermSetUser,
  entityType: EntityType,
  entityId: string,
  signal: AbortSignal,
): Promise<void> {
  const check = await gateParent(db, actor, entityType, entityId, signal);
  if (!check.ok) {
    throw new TRPCError({ code: "NOT_FOUND", message: check.error.id });
  }
}

export const collaborationRouter = router({
  listNotes: protectedProcedure.input(entityInput).query(async ({ ctx, input }) => {
    const signal = AbortSignal.timeout(10_000);
    await gated(ctx.db, ctx.actor, input.entityType, input.entityId, signal);
    return listNotes(ctx.db, input.entityType, input.entityId, signal);
  }),

  listChangeLog: protectedProcedure.input(entityInput).query(async ({ ctx, input }) => {
    const signal = AbortSignal.timeout(10_000);
    await gated(ctx.db, ctx.actor, input.entityType, input.entityId, signal);
    return listChangeLogForViewer(
      ctx.db,
      toRefActor(ctx.actor),
      input.entityType,
      input.entityId,
      signal,
    );
  }),

  listComments: protectedProcedure.input(entityInput).query(async ({ ctx, input }) => {
    const signal = AbortSignal.timeout(10_000);
    await gated(ctx.db, ctx.actor, input.entityType, input.entityId, signal);
    return listCommentsForEntity(ctx.db, ctx.actor, input.entityType, input.entityId, signal);
  }),
});
