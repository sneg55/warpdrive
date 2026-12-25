import { attachRefLabels } from "@/features/custom-fields/refLabels";
import { viewerTimeZone } from "@/features/identity/viewerTimeZone";
import { timeZoneInput } from "@/schemas/timeZoneInput";
import { protectedProcedure, router } from "@/server/trpc/trpc";
import type { DealVisibilitySession } from "@/types/session";
import { getLeadById, listLeads } from "./leadRepo";
import { leadsForPerson } from "./leadsForPerson";
import { leadTimeline as loadLeadTimeline } from "./leadTimeline";
import { leadByIdInput, leadListInput, leadsForPersonInput, leadTimelineInput } from "./schemas";

function actorToSession(actor: {
  id: string;
  type: string;
  isActive: boolean;
  groupIds: ReadonlySet<string>;
  managedUserIds?: ReadonlySet<string>;
}): DealVisibilitySession {
  return {
    userId: actor.id,
    isAdmin: actor.type === "admin",
    isActive: actor.isActive,
    sessionLive: true,
    visibilityGroupIds: Array.from(actor.groupIds),
    managedUserIds: Array.from(actor.managedUserIds ?? []),
  };
}

export const leadRouter = router({
  list: protectedProcedure
    .input(leadListInput.extend({ timeZone: timeZoneInput }))
    .query(async ({ ctx, input }) => {
      const signal = AbortSignal.timeout(10_000);
      const { timeZone, ...listInput } = input;
      const zone = await viewerTimeZone(ctx.db, ctx.actor.id, timeZone, signal);
      const res = await listLeads(ctx.db, actorToSession(ctx.actor), listInput, signal, zone);
      return attachRefLabels(ctx.db, ctx.actor, "lead", res, signal);
    }),
  byId: protectedProcedure
    .input(leadByIdInput)
    .query(({ ctx, input }) =>
      getLeadById(ctx.db, actorToSession(ctx.actor), input.id, AbortSignal.timeout(10_000)),
    ),
  forPerson: protectedProcedure
    .input(leadsForPersonInput)
    .query(({ ctx, input }) =>
      leadsForPerson(
        ctx.db,
        actorToSession(ctx.actor),
        input.personId,
        AbortSignal.timeout(10_000),
      ),
    ),
  leadTimeline: protectedProcedure
    .input(leadTimelineInput)
    .query(({ ctx, input }) =>
      loadLeadTimeline(
        ctx.db,
        actorToSession(ctx.actor),
        input.leadId,
        AbortSignal.timeout(10_000),
      ),
    ),
});
