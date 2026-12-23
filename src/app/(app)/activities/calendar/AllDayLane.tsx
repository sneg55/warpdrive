import { useDroppable } from "@dnd-kit/core";
import {
  ALL_DAY_ROW_HEIGHT_PX,
  splitAllDay,
  splitAllDayDisplay,
} from "@/features/activities/agendaLayout";
import type { CalendarActivity } from "@/features/activities/calendar";
import { cn } from "@/lib/utils";
import { DraggableChip } from "./DraggableChip";
import { MoreActivitiesChip } from "./MoreActivitiesChip";

export function AllDayLane({
  iso,
  dayLabel,
  items,
  rows,
  onOpenActivity,
}: {
  iso: string;
  dayLabel: string;
  items: CalendarActivity[];
  rows: number;
  onOpenActivity: (activity: CalendarActivity) => void;
}): React.ReactNode {
  const { allDay } = splitAllDay(items);
  const { visible, hidden } = splitAllDayDisplay(allDay, rows);
  const { setNodeRef, isOver } = useDroppable({
    id: `all-day:${iso}`,
    data: { iso, allDay: true },
  });
  return (
    // biome-ignore lint/a11y/useSemanticElements: a calendar lane is not a form <fieldset>
    <div
      ref={setNodeRef}
      data-all-day-lane
      role="group"
      aria-label={`All day, ${dayLabel}`}
      className={cn("overflow-hidden border-l border-border px-0.5", isOver && "bg-accent/60")}
      style={{ height: rows * ALL_DAY_ROW_HEIGHT_PX }}
    >
      {visible.map((a) => (
        <DraggableChip key={a.id} activity={a} iso={iso} onOpen={onOpenActivity} />
      ))}
      {hidden.length > 0 && <MoreActivitiesChip activities={hidden} onOpen={onOpenActivity} />}
    </div>
  );
}
