import {
  type Active,
  type CollisionDetection,
  type DndContextProps,
  type DragEndEvent,
  KeyboardCode,
  KeyboardSensor,
  PointerSensor,
  rectIntersection,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { startTransition, useOptimistic, useState } from "react";
import { useActionError } from "@/components/shell/ActionErrorProvider";
import { STRINGS } from "@/constants/strings";
import { editActivityAction } from "@/features/activities/actions";
import type { CalendarActivity } from "@/features/activities/calendar";
import {
  type CalendarChipActivity,
  moveActivity,
  reschedulePatch,
  resizeActivity,
} from "@/features/activities/calendarDrag";
import { isoToDayHeading, isoToDayLabel } from "@/features/activities/dayHeading";
import { useInvalidateActivityLists } from "@/features/activities/useInvalidateActivityLists";
import { settleAction } from "@/lib/actionFailure";
import { useResolvedZone } from "@/lib/useViewerZone";
import { zonedTime, zonedYmd } from "@/lib/zonedDay";
import { readCsrfToken } from "@/utils/csrfCookie";
import type { CalendarDragData } from "./DraggableChip";

type DragPosition = Pick<DragEndEvent, "active" | "over" | "delta">;

export interface CalendarDrag {
  shown: CalendarChipActivity[];
  dragged: CalendarActivity | null;
  targetLabel: string;
  announcement: string;
  contextProps: DndContextProps;
}

const A = STRINGS.board.announcements;
const KEYBOARD_CODES = {
  start: [KeyboardCode.Space],
  cancel: [KeyboardCode.Esc],
  end: [KeyboardCode.Space, KeyboardCode.Enter],
};

function dragDataOf(active: Active): CalendarDragData {
  return active.data.current as CalendarDragData;
}

const matchingLane: CollisionDetection = (args) => {
  const { activity, mode } = dragDataOf(args.active);
  if (mode === "resize") return [];
  return rectIntersection({
    ...args,
    droppableContainers: args.droppableContainers.filter(
      (c) => (c.data.current as { allDay: boolean }).allDay === activity.allDay,
    ),
  });
};

const accessibility: DndContextProps["accessibility"] = {
  announcements: {
    onDragStart: ({ active }) => A.pickedUp(dragDataOf(active).activity.subject, ""),
    onDragOver: () => undefined,
    onDragEnd: () => STRINGS.calendar.dropped,
    onDragCancel: () => A.cancelled,
  },
  screenReaderInstructions: { draggable: STRINGS.calendar.dragInstructions },
};

function rescheduled({ active, over, delta }: DragPosition, zone: string): CalendarActivity | null {
  const { activity, iso, mode } = dragDataOf(active);
  if (mode === "resize") return resizeActivity(activity, delta.y, zone);
  if (over === null) return null;
  const { iso: toIso } = over.data.current as { iso: string };
  return moveActivity(activity, { fromIso: iso, toIso, deltaPx: delta.y }, zone);
}

function describeTarget(
  a: CalendarActivity,
  formatDay: (iso: string) => string,
  zone: string,
): string {
  const day = formatDay(zonedYmd(a.dueAt, zone));
  if (a.allDay) return day;
  const start = `${day}, ${zonedTime(a.dueAt, zone)}`;
  if (a.durationMinutes === null) return start;
  return `${start} to ${zonedTime(new Date(a.dueAt.getTime() + a.durationMinutes * 60_000), zone)}`;
}

export function useCalendarDrag(activities: CalendarActivity[], onSaved: () => void): CalendarDrag {
  const zone = useResolvedZone();
  const reportError = useActionError();
  const invalidateActivityLists = useInvalidateActivityLists();
  const [dragged, setDragged] = useState<CalendarActivity | null>(null);
  const [targetLabel, setTargetLabel] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [shown, showRescheduled] = useOptimistic(
    activities,
    (current: CalendarChipActivity[], next: CalendarActivity) =>
      current.map((a) => (a.id === next.id ? { ...next, saving: true } : a)),
  );
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { keyboardCodes: KEYBOARD_CODES }),
  );

  function save(before: CalendarActivity, after: CalendarActivity): void {
    startTransition(async () => {
      showRescheduled(after);
      const r = await settleAction(() =>
        editActivityAction(reschedulePatch(before, after), readCsrfToken()),
      );
      if (!r.ok) {
        reportError(r.error);
        return;
      }
      await invalidateActivityLists();
      onSaved();
    });
  }

  function showTarget(position: DragPosition): void {
    const target = rescheduled(position, zone) ?? dragDataOf(position.active).activity;
    setTargetLabel(describeTarget(target, isoToDayHeading, zone));
    setAnnouncement(describeTarget(target, isoToDayLabel, zone));
  }

  function endDrag(): void {
    setDragged(null);
    setTargetLabel("");
    setAnnouncement("");
  }

  return {
    shown,
    dragged,
    targetLabel,
    announcement,
    contextProps: {
      sensors,
      collisionDetection: matchingLane,
      accessibility,
      onDragStart: ({ active }) => {
        const { activity, mode } = dragDataOf(active);
        if (mode === "move") setDragged(activity);
        setTargetLabel(describeTarget(activity, isoToDayHeading, zone));
      },
      onDragMove: showTarget,
      onDragOver: showTarget,
      onDragCancel: endDrag,
      onDragEnd: (e) => {
        endDrag();
        const after = rescheduled(e, zone);
        if (after !== null) save(dragDataOf(e.active).activity, after);
      },
    },
  };
}
