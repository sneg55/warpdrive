import { useDraggable } from "@dnd-kit/core";
import { STRINGS } from "@/constants/strings";
import type { CalendarActivity } from "@/features/activities/calendar";
import { type CalendarChipActivity, canResize } from "@/features/activities/calendarDrag";
import { useResolvedZone } from "@/lib/useViewerZone";
import { cn } from "@/lib/utils";
import { zonedYmd } from "@/lib/zonedDay";
import { ActivityChip } from "./calendarChip";
import { DragTargetLabel } from "./DragTargetLabel";

export interface CalendarDragData {
  activity: CalendarActivity;
  iso: string;
  mode: "move" | "resize";
}

interface DraggableChipProps {
  activity: CalendarChipActivity;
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
  const zone = useResolvedZone();
  const id = iso === zonedYmd(activity.dueAt, zone) ? activity.id : `${activity.id}:${iso}`;
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id,
    data: { activity, iso, mode: "move" } satisfies CalendarDragData,
  });
  const {
    attributes: edgeAttributes,
    listeners: edgeListeners,
    setNodeRef: setEdgeRef,
    transform,
    isDragging: isResizing,
  } = useDraggable({
    id: `resize:${id}`,
    data: { activity, iso, mode: "resize" } satisfies CalendarDragData,
  });
  const stretch = transform?.y ?? 0;
  const draggable = activity.saving !== true;
  return (
    <div
      ref={setNodeRef}
      className={cn(className, isDragging && "opacity-40", isResizing && "z-20 overflow-visible")}
      style={style && { ...style, height: style.height + stretch }}
    >
      <ActivityChip
        a={activity}
        onOpen={onOpen}
        className={chipClassName}
        dragProps={{ ref: setActivatorNodeRef, ...(draggable && { ...attributes, ...listeners }) }}
      />
      {canResize(activity, zone) && (
        <button
          ref={setEdgeRef}
          {...(draggable && { ...edgeAttributes, ...edgeListeners })}
          type="button"
          onClick={() => onOpen(activity)}
          aria-label={STRINGS.calendar.resize(activity.subject)}
          className={cn(
            "absolute inset-x-0 bottom-0 h-1.5",
            draggable && "cursor-ns-resize hover:bg-foreground/20",
          )}
        />
      )}
      {isResizing && <DragTargetLabel className="bottom-1.5" />}
    </div>
  );
}
