import { useDraggable } from "@dnd-kit/core";
import { STRINGS } from "@/constants/strings";
import type { CalendarActivity } from "@/features/activities/calendar";
import { canResize } from "@/features/activities/calendarDrag";
import { localDayIso } from "@/features/activities/weekAgenda";
import { cn } from "@/lib/utils";
import { ActivityChip } from "./calendarChip";

export interface CalendarDragData {
  activity: CalendarActivity;
  iso: string;
  mode: "move" | "resize";
}

interface DraggableChipProps {
  activity: CalendarActivity;
  iso: string;
  onOpen: (activity: CalendarActivity) => void;
  chipClassName?: string;
  className?: string;
  style?: React.CSSProperties & { height: number };
}

export function DraggableChip({
  activity,
  iso,
  onOpen,
  chipClassName,
  className,
  style,
}: DraggableChipProps): React.ReactNode {
  const id = iso === localDayIso(activity.dueAt) ? activity.id : `${activity.id}:${iso}`;
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id,
    data: { activity, iso, mode: "move" } satisfies CalendarDragData,
  });
  const {
    attributes: edgeAttributes,
    listeners: edgeListeners,
    setNodeRef: setEdgeRef,
    transform,
  } = useDraggable({
    id: `resize:${id}`,
    data: { activity, iso, mode: "resize" } satisfies CalendarDragData,
  });
  const stretch = transform?.y ?? 0;
  return (
    <div
      ref={setNodeRef}
      className={cn(className, isDragging && "opacity-40")}
      style={style && { ...style, height: style.height + stretch }}
    >
      <ActivityChip
        a={activity}
        onOpen={onOpen}
        className={chipClassName}
        dragProps={{ ref: setActivatorNodeRef, ...attributes, ...listeners }}
      />
      {canResize(activity) && (
        <button
          ref={setEdgeRef}
          {...edgeAttributes}
          {...edgeListeners}
          type="button"
          aria-label={STRINGS.calendar.resize(activity.subject)}
          className="absolute inset-x-0 bottom-0 h-1.5 cursor-ns-resize hover:bg-foreground/20"
        />
      )}
    </div>
  );
}
