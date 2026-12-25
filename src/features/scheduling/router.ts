import { TRPCError } from "@trpc/server";
import { env } from "@/config/env";
import { protectedProcedure, router } from "@/server/trpc/trpc";
import { bookingForActivity } from "./bookingForActivity";
import { calendarStatus, countUnsentInvites, linkDefaults, ownerBusyTimes } from "./calendarReads";
import { resolveCalendarVia } from "./google/access";
import { listLinks } from "./linkList";
import { getLink } from "./linksRepo";
import { bookedActivityInput, linkIdInput, ownerBusyInput } from "./schemas";

const READ_TIMEOUT_MS = 10_000;
const readSignal = () => AbortSignal.timeout(READ_TIMEOUT_MS);

export const schedulingRouter = router({
  links: protectedProcedure.query(({ ctx }) => listLinks(ctx.db, ctx.actor.id, readSignal())),

  link: protectedProcedure.input(linkIdInput).query(async ({ ctx, input }) => {
    const r = await getLink(ctx.db, ctx.actor.id, input.id, readSignal());
    if (!r.ok) throw new TRPCError({ code: "NOT_FOUND", message: r.error.id });
    return r.value;
  }),

  linkDefaults: protectedProcedure.query(({ ctx }) => linkDefaults(ctx.db, readSignal())),

  connection: protectedProcedure.query(({ ctx }) =>
    calendarStatus(
      ctx.db,
      { resolve: resolveCalendarVia(ctx.db), googleConfigured: env.googleConfigured },
      ctx.actor.id,
      readSignal(),
    ),
  ),

  unsent: protectedProcedure.query(({ ctx }) =>
    countUnsentInvites(ctx.db, ctx.actor.id, readSignal()),
  ),

  bookingForActivity: protectedProcedure
    .input(bookedActivityInput)
    .query(({ ctx, input }) =>
      bookingForActivity(ctx.db, ctx.actor, input.activityId, readSignal()),
    ),

  ownerBusy: protectedProcedure
    .input(ownerBusyInput)
    .query(({ ctx, input }) =>
      ownerBusyTimes(
        ctx.db,
        resolveCalendarVia(ctx.db),
        { userId: ctx.actor.id, ...input },
        readSignal(),
      ),
    ),
});
