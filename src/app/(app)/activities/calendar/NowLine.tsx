import { AGENDA_GUTTER_WIDTH, HOUR_HEIGHT_PX } from "@/features/activities/weekAgenda";
import { zonedMinuteOfDay } from "@/lib/zonedDay";

export function NowLine({ now, zone }: { now: Date; zone: string }): React.ReactNode {
  const topPx = (zonedMinuteOfDay(now, zone) / 60) * HOUR_HEIGHT_PX;
  return (
    <div
      aria-hidden
      data-now-line
      className="pointer-events-none absolute z-20 flex items-center"
      style={{ top: topPx, left: `calc(${AGENDA_GUTTER_WIDTH} - 0.25rem)`, right: 0 }}
    >
      <span className="h-2 w-2 shrink-0 rounded-full bg-destructive" />
      <span className="h-px w-full bg-destructive" />
    </div>
  );
}
