import { DndContext, DragOverlay } from "@dnd-kit/core";
import type { CalendarActivity } from "@/features/activities/calendar";
import { ActivityChip } from "./calendarChip";
import { DragTargetContext, DragTargetLabel } from "./DragTargetLabel";
import type { CalendarDrag } from "./useCalendarDrag";

export function CalendarDragLayer({
  drag,
  onOpen,
  children,
}: {
  drag: CalendarDrag;
  onOpen: (activity: CalendarActivity) => void;
  children: React.ReactNode;
}): React.ReactNode {
  return (
    <DragTargetContext value={drag.targetLabel}>
      <div aria-live="assertive" className="sr-only">
        {drag.announcement}
      </div>
      <DndContext id="calendar" {...drag.contextProps}>
        {children}
        <DragOverlay>
          {drag.dragged !== null && (
            <>
              <ActivityChip a={drag.dragged} onOpen={onOpen} className="h-full" />
              <DragTargetLabel className="top-full" />
            </>
          )}
        </DragOverlay>
      </DndContext>
    </DragTargetContext>
  );
}
