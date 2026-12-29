import { extensionRouters } from "@/extensions/server/routers";
import { activitiesRouter } from "@/features/activities/router";
import { brevoRouter } from "@/features/brevo/router";
import { collaborationRouter } from "@/features/collaboration/router";
import { contactsRouter } from "@/features/contacts/router";
import { customFieldsRouter } from "@/features/custom-fields/router";
import { dealRouter } from "@/features/deals/dealRouter";
import { mailLabelsRouter } from "@/features/email/mailLabelsRouter";
import { emailRouter } from "@/features/email/router";
import { enrichmentRouter } from "@/features/enrichment/router";
import { filesRouter } from "@/features/files/router";
import { goalsRouter } from "@/features/goals/router";
import { importRouter } from "@/features/import/router";
import { intercomRouter } from "@/features/intercom/router";
import { labelsRouter } from "@/features/labels/router";
import { leadRouter } from "@/features/leads/leadRouter";
import { notificationsRouter } from "@/features/notifications/router";
import { oauthRouter } from "@/features/oauth/router";
import { pipelineRouter } from "@/features/pipelines/pipelineRouter";
import { versionRouter } from "@/features/release/router";
import { savedFiltersRouter } from "@/features/saved-filters/router";
import { schedulingRouter } from "@/features/scheduling/router";
import { searchRouter } from "@/features/search/router";
import { statsRouter } from "@/features/stats/router";
import { xDmsRouter } from "@/features/x-dms/router";
import { identityRouter } from "./routers/identity";
import { realtimeRouter } from "./routers/realtime";
import { router } from "./trpc";

export const appRouter = router({
  ...extensionRouters,
  identity: identityRouter,
  realtime: realtimeRouter,
  pipeline: pipelineRouter,
  deal: dealRouter,
  contacts: contactsRouter,
  customFields: customFieldsRouter,
  collaboration: collaborationRouter,
  activities: activitiesRouter,
  import: importRouter,
  intercom: intercomRouter,
  brevo: brevoRouter,
  labels: labelsRouter,
  mailLabels: mailLabelsRouter,
  lead: leadRouter,
  email: emailRouter,
  enrichment: enrichmentRouter,
  files: filesRouter,
  goals: goalsRouter,
  notifications: notificationsRouter,
  oauth: oauthRouter,
  savedFilters: savedFiltersRouter,
  scheduling: schedulingRouter,
  search: searchRouter,
  stats: statsRouter,
  version: versionRouter,
  xDms: xDmsRouter,
});

export type AppRouter = typeof appRouter;

export const createCaller = appRouter.createCaller;
