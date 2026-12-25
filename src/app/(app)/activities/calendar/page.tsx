import { redirect } from "next/navigation";
import { z } from "zod";
import { ACTIVITY_LINK_PARAM } from "@/constants/activityLink";
import { STRINGS } from "@/constants/strings";
import type { Db } from "@/db/client";
import { calendarRange } from "@/features/activities/calendar";
import { parseCalendarParams, selectWindow } from "@/features/activities/calendarView";
import { type EditableActivity, getActivityForEdit } from "@/features/activities/getForEdit";
import { getPreferencesForActor } from "@/features/identity/preferencesForActor";
import type { PermSetUser } from "@/features/permissions/effective";
import { resolveDisplayZone } from "@/lib/displayZone";
import { zonedYmd } from "@/lib/zonedDay";
import { createContext } from "@/server/trpc/context";
import { ActivitiesToggle } from "../ActivitiesToggle";
import { BrowserTodayRedirect } from "./BrowserTodayRedirect";
import { FilterableCalendar } from "./FilterableCalendar";
import { LinkedActivityDialog } from "./LinkedActivityDialog";

export const metadata = { title: STRINGS.titles.calendar };

async function readLinkedActivity(
  db: Db,
  actor: PermSetUser,
  linked: string | string[] | undefined,
  signal: AbortSignal,
): Promise<EditableActivity | null> {
  const id = z.uuid().safeParse(linked);
  if (!id.success) return null;
  const activity = await getActivityForEdit(db, actor, id.data, signal);
  return activity.ok ? activity.value : null;
}

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<React.ReactNode> {
  const ctx = await createContext();
  if (ctx.actor === null) {
    redirect("/login");
  }

  const sp = await searchParams;
  const { timezone } = await getPreferencesForActor(ctx.db, ctx.actor.id);
  const { view, anchorIso } = parseCalendarParams(
    {
      view: typeof sp.view === "string" ? sp.view : undefined,
      d: typeof sp.d === "string" ? sp.d : undefined,
    },
    zonedYmd(new Date(), resolveDisplayZone(timezone)),
  );
  const { days, range } = selectWindow(view, anchorIso);
  const dayIsos = days.map((d) => d.toISOString().slice(0, 10));
  const signal = AbortSignal.timeout(10_000);
  const linked = sp[ACTIVITY_LINK_PARAM];
  const usesServerToday = sp.d === undefined && (timezone === null || timezone === "");
  const [activities, linkedActivity] = await Promise.all([
    calendarRange(ctx.db, ctx.actor, range, signal),
    readLinkedActivity(ctx.db, ctx.actor, linked, signal),
  ]);

  return (
    <div className="p-4">
      <h1 className="sr-only">{STRINGS.nav.activities}</h1>
      <ActivitiesToggle active="calendar" />
      {usesServerToday && (
        <BrowserTodayRedirect view={view} anchorIso={anchorIso} dayIsos={dayIsos} />
      )}
      <FilterableCalendar
        view={view}
        anchorIso={anchorIso}
        dayIsos={dayIsos}
        activities={activities}
      />
      {linked !== undefined && (
        <LinkedActivityDialog key={String(linked)} activity={linkedActivity} />
      )}
    </div>
  );
}
