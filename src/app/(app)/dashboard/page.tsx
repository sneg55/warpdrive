import { STRINGS } from "@/constants/strings";
import { db } from "@/db/client";
import { DashboardHeaderSection } from "@/extensions/server/dashboard";
import { getPreferencesForActor } from "@/features/identity/preferencesForActor";
import { can } from "@/features/permissions/can";
import { loadDashboardConfig } from "@/features/stats/stageNames";
import { Dashboard } from "@/features/stats/ui/Dashboard";
import { resolveDisplayZone } from "@/lib/displayZone";
import { zonedYmd } from "@/lib/zonedDay";
import { createContext } from "@/server/trpc/context";

export const metadata = { title: STRINGS.dashboard.title };

export default async function DashboardPage(): Promise<React.ReactNode> {
  const ctx = await createContext();
  if (ctx.actor === null) {
    return <main>Unauthorized</main>;
  }

  const canViewOthers = can(ctx.actor, "stats.viewOthers");
  const canManageGoals = can(ctx.actor, "goals.manage");
  const signal = AbortSignal.timeout(5000);
  const [{ currency, defaultPipelineId }, prefs] = await Promise.all([
    loadDashboardConfig(ctx.db, signal),
    getPreferencesForActor(db, ctx.actor.id),
  ]);
  const today =
    prefs.timezone === null ? null : zonedYmd(new Date(), resolveDisplayZone(prefs.timezone));

  return (
    <main aria-label={STRINGS.dashboard.title}>
      <Dashboard
        canViewOthers={canViewOthers}
        canManageGoals={canManageGoals}
        today={today}
        currency={currency}
        defaultPipelineId={defaultPipelineId}
        headerSection={<DashboardHeaderSection actor={ctx.actor} />}
      />
    </main>
  );
}
