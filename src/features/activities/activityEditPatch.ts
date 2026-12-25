import { composeDueAt, isoToZonedParts } from "./activityTime";
import type { ActivityUpdateInput } from "./schemas";

export interface EditableActivity {
  id: string;
  subject: string;
  typeId: string;
  priority: string | null;
  dueAtIso: string | null;
  allDay: boolean;
  durationMinutes: number | null;
  location: string | null;
  done: boolean;
  assigneeId?: string | null;
}

export interface EditFormState {
  subject: string;
  typeId: string;
  priority: string;
  date: string;
  time: string;
  location: string;
}

export function buildActivityPatch(
  activity: EditableActivity,
  state: EditFormState,
  zone: string,
): ActivityUpdateInput | null {
  const patch: ActivityUpdateInput = { id: activity.id };
  let changed = false;

  const subject = state.subject.trim();
  if (subject !== activity.subject) {
    patch.subject = subject;
    changed = true;
  }
  if (state.typeId !== activity.typeId) {
    patch.typeId = state.typeId;
    changed = true;
  }
  const priority = state.priority === "" ? null : state.priority;
  if (priority !== activity.priority) {
    patch.priority = priority;
    changed = true;
  }
  const shown = isoToZonedParts(activity.dueAtIso, activity.allDay, zone);
  if (state.date !== shown.date || state.time !== shown.time) {
    const { iso: dueAt, allDay } = composeDueAt(state.date, state.time, zone);
    patch.dueAt = dueAt;
    patch.allDay = allDay;
    if (allDay && !activity.allDay) {
      patch.endAt = null;
      patch.durationMinutes = null;
    }
    changed = true;
  }
  const location = state.location.trim() === "" ? null : state.location.trim();
  if (location !== activity.location) {
    patch.location = location;
    changed = true;
  }
  return changed ? patch : null;
}
