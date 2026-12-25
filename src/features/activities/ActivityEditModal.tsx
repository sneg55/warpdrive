"use client";
import type React from "react";
import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, type SelectOption } from "@/components/ui/Select";
import { TimePicker } from "@/components/ui/TimePicker";
import { ACTIVITY_PRIORITIES, ACTIVITY_PRIORITY_KEYS } from "@/constants/activityPriorities";
import { FIELD_INPUT as FIELD } from "@/constants/formStyles";
import { ActivityBookingDetails } from "@/features/scheduling/ui/ActivityBookingDetails";
import { actionFailureMessage, settleAction } from "@/lib/actionFailure";
import { trpc } from "@/lib/trpc-client";
import { useResolvedZone } from "@/lib/useViewerZone";
import { readCsrfToken } from "@/utils/csrfCookie";
import { ActivityDatePicker } from "./ActivityDatePicker";
import { ActivityTypeIcon } from "./ActivityTypeIcon";
import { completeActivityAction, deleteActivityAction, editActivityAction } from "./actions";
import { buildActivityPatch, type EditableActivity } from "./activityEditPatch";
import {
  ACTIVITY_COMPLETE_COPY,
  ACTIVITY_DELETE_COPY,
  ACTIVITY_SAVE_COPY,
} from "./activityFailureCopy";
import { isoToZonedParts } from "./activityTime";
import { useInvalidateActivityLists } from "./useInvalidateActivityLists";

const NO_PRIORITY_LABEL = "No priority";

export type { EditableActivity } from "./activityEditPatch";

interface Props {
  activity: EditableActivity;
  onClose: () => void;
  onSaved?: () => void;
  onMarkedDone?: (activityId: string) => void;
}

export function ActivityEditModal({
  activity,
  onClose,
  onSaved,
  onMarkedDone,
}: Props): React.ReactNode {
  const currentZone = useResolvedZone();
  const [zone] = useState(currentZone);
  const typesQ = trpc.activities.listTypes.useQuery();
  const invalidateActivityLists = useInvalidateActivityLists();
  const types = typesQ.data ?? [];
  const [opened] = useState(activity);
  const initialParts = isoToZonedParts(opened.dueAtIso, opened.allDay, zone);

  const [typeId, setTypeId] = useState(activity.typeId);
  const effectiveTypeId = typeId === "" ? (types[0]?.id ?? "") : typeId;
  const [subject, setSubject] = useState(activity.subject);
  const [priority, setPriority] = useState(activity.priority ?? "");
  const [date, setDate] = useState(initialParts.date);
  const [time, setTime] = useState(initialParts.time);
  const [location, setLocation] = useState(activity.location ?? "");
  const [doneNow, setDoneNow] = useState(activity.done);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function save(): Promise<void> {
    if (subject.trim() === "") {
      setError("Subject is required");
      return;
    }
    const patch = buildActivityPatch(
      opened,
      { subject, typeId, priority, date, time, location },
      zone,
    );
    if (patch === null) {
      onClose();
      return;
    }
    setPending(true);
    setError(null);
    const r = await settleAction(() => editActivityAction(patch, readCsrfToken()));
    if (!r.ok) {
      setPending(false);
      setError(actionFailureMessage(ACTIVITY_SAVE_COPY, r.error));
      return;
    }
    await invalidateActivityLists();
    setPending(false);
    onSaved?.();
    onClose();
  }

  async function remove(): Promise<void> {
    setPending(true);
    setError(null);
    const r = await settleAction(() => deleteActivityAction({ id: activity.id }, readCsrfToken()));
    if (!r.ok) {
      setPending(false);
      setError(actionFailureMessage(ACTIVITY_DELETE_COPY, r.error));
      return;
    }
    await invalidateActivityLists();
    setPending(false);
    onSaved?.();
    onClose();
  }

  async function toggleDone(): Promise<void> {
    const next = !doneNow;
    setPending(true);
    setError(null);
    const r = await settleAction(() =>
      completeActivityAction({ id: activity.id, done: next }, readCsrfToken()),
    );
    if (!r.ok) {
      setPending(false);
      setError(actionFailureMessage(ACTIVITY_COMPLETE_COPY, r.error));
      return;
    }
    await invalidateActivityLists();
    setPending(false);
    setDoneNow(next);
    onSaved?.();
    if (next) onMarkedDone?.(activity.id);
  }

  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        className="flex max-h-[90vh] max-w-md flex-col gap-0 overflow-hidden bg-card p-0"
      >
        <DialogHeader className="border-b px-5 py-3">
          <DialogTitle className="text-base font-semibold">Edit activity</DialogTitle>
        </DialogHeader>

        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto px-5 py-4 text-sm">
          <div className="block">
            <span className="mb-1 block font-medium">Type</span>
            <Select
              ariaLabel="Activity type"
              value={effectiveTypeId}
              onChange={setTypeId}
              options={types.map<SelectOption>((t) => ({
                value: t.id,
                label: t.name,
                icon: <ActivityTypeIcon typeKey={t.key} />,
              }))}
            />
          </div>
          <label className="block">
            <span className="mb-1 block font-medium">Subject</span>
            <input
              aria-label="Subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className={FIELD}
            />
          </label>
          <div className="block">
            <span className="mb-1 block font-medium">Priority</span>
            <Select
              ariaLabel="Priority"
              value={priority}
              onChange={setPriority}
              placeholder={NO_PRIORITY_LABEL}
              options={[
                { value: "", label: NO_PRIORITY_LABEL },
                ...ACTIVITY_PRIORITY_KEYS.map<SelectOption>((k) => ({
                  value: k,
                  label: ACTIVITY_PRIORITIES[k].name,
                })),
              ]}
            />
          </div>
          <div className="block">
            <span className="mb-1 block font-medium">Due date</span>
            <ActivityDatePicker
              ariaLabel="Due date"
              value={date === "" ? null : date}
              onChange={(v) => setDate(v ?? "")}
              assigneeId={activity.assigneeId ?? null}
            />
          </div>
          <div className="block">
            <span className="mb-1 block font-medium">Start time</span>
            <TimePicker ariaLabel="Start time" value={time} onChange={setTime} />
          </div>
          <label className="block">
            <span className="mb-1 block font-medium">Location</span>
            <input
              aria-label="Location"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Add location"
              className={FIELD}
            />
          </label>
          <ActivityBookingDetails activityId={activity.id} />
        </div>

        {error !== null && (
          <p
            role="alert"
            className="mx-5 mb-4 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {error}
          </p>
        )}

        <div className="flex items-center justify-between border-t px-5 py-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void remove()}
              disabled={pending}
              className="rounded-md border px-3 py-1.5 text-sm text-red-700 transition-transform hover:bg-red-50 active:not-disabled:scale-[0.96] disabled:opacity-50"
            >
              Delete
            </button>
            <button
              type="button"
              onClick={() => void toggleDone()}
              disabled={pending}
              className="rounded-md border px-3 py-1.5 text-sm transition-transform hover:bg-accent active:not-disabled:scale-[0.96] disabled:opacity-50"
            >
              {doneNow ? "Reopen" : "Mark as done"}
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border px-3 py-1.5 text-sm transition-transform hover:bg-accent active:scale-[0.96]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void save()}
              disabled={pending}
              className="rounded-md bg-action px-4 py-1.5 text-sm font-medium text-action-foreground transition-transform hover:opacity-90 active:not-disabled:scale-[0.96] disabled:opacity-50"
            >
              {pending ? "Saving..." : "Save"}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
