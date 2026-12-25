"use client";
import { Building2, CalendarClock, Clock, User } from "lucide-react";
import type React from "react";
import { useState } from "react";
import { Combobox, type ComboboxOption } from "@/components/ui/Combobox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, type SelectOption } from "@/components/ui/Select";
import { TimePicker } from "@/components/ui/TimePicker";
import { ACTIVITY_PRIORITIES, ACTIVITY_PRIORITY_KEYS } from "@/constants/activityPriorities";
import { ActivityDatePicker } from "@/features/activities/ActivityDatePicker";
import { composeDueAt } from "@/features/activities/activityTime";
import { ComposerFieldRow } from "@/features/deal-workspace/composer/ComposerFieldRow";
import { TypeIconRail } from "@/features/deal-workspace/composer/TypeIconRail";
import { actionFailureMessage, settleAction } from "@/lib/actionFailure";
import { trpc } from "@/lib/trpc-client";
import { useResolvedZone } from "@/lib/useViewerZone";
import { readCsrfToken } from "@/utils/csrfCookie";
import { createActivityAction } from "./actions";
import { ACTIVITY_CREATE_COPY } from "./activityFailureCopy";
import { useInvalidateActivityLists } from "./useInvalidateActivityLists";

const ICON = "h-4 w-4";

function composedDue(
  date: string,
  time: string,
  zone: string,
): { dueAt: string | null; allDay: boolean } {
  const { iso, allDay } = composeDueAt(date, time, zone);
  return { dueAt: iso, allDay };
}

export function AddActivityModal({
  onClose,
  onCreated,
  dealId = null,
  leadId = null,
  defaultDate = "",
  defaultTime = "",
}: {
  onClose: () => void;
  onCreated?: () => void;
  dealId?: string | null;
  leadId?: string | null;
  defaultDate?: string;
  defaultTime?: string;
}): React.ReactNode {
  const zone = useResolvedZone();
  const typesQ = trpc.activities.listTypes.useQuery();
  const peopleQ = trpc.contacts.listPeople.useQuery({ offset: 0, limit: 500 });
  const orgsQ = trpc.contacts.listOrgs.useQuery({ offset: 0, limit: 500 });
  const invalidateActivityLists = useInvalidateActivityLists();
  const types = typesQ.data ?? [];

  const [typeId, setTypeId] = useState("");
  const [subject, setSubject] = useState("");
  const [priority, setPriority] = useState("");
  const [due, setDue] = useState(defaultDate);
  const [startTime, setStartTime] = useState(defaultTime);
  const [personId, setPersonId] = useState("");
  const [orgId, setOrgId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const effectiveTypeId = typeId === "" ? (types[0]?.id ?? "") : typeId;
  const dueRequired = leadId !== null || dealId !== null;

  async function submit(): Promise<void> {
    if (subject.trim() === "") {
      setError("Subject is required");
      return;
    }
    if (effectiveTypeId === "") {
      setError("Activity type unavailable");
      return;
    }
    if (dueRequired && due === "") {
      setError("Due date is required");
      return;
    }
    setPending(true);
    setError(null);
    const r = await settleAction(() =>
      createActivityAction(
        {
          typeId: effectiveTypeId,
          subject: subject.trim(),
          priority: priority === "" ? null : priority,
          ...(due === "" ? { dueAt: null, allDay: false } : composedDue(due, startTime, zone)),
          durationMinutes: null,
          dealId,
          leadId,
          personId: personId === "" ? null : personId,
          orgId: orgId === "" ? null : orgId,
          guestPersonIds: [],
          participantUserIds: [],
          customFields: {},
        },
        readCsrfToken(),
      ),
    );
    if (!r.ok) {
      setPending(false);
      setError(actionFailureMessage(ACTIVITY_CREATE_COPY, r.error));
      return;
    }
    try {
      await invalidateActivityLists();
    } finally {
      setPending(false);
    }
    onCreated?.();
    onClose();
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
        className="max-w-md gap-0 overflow-hidden bg-card p-0"
      >
        <DialogHeader className="border-b px-5 py-3">
          <DialogTitle className="text-base font-semibold">Add activity</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-3 px-5 py-4 text-sm">
          <input
            aria-label="Subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Subject"
            className="w-full rounded-md border px-3 py-2 text-display font-medium outline-none focus:border-primary focus:ring-1 focus:ring-primary placeholder:text-muted-foreground"
          />
          <TypeIconRail types={types} value={effectiveTypeId} onChange={setTypeId} />

          <ComposerFieldRow icon={<Clock className={ICON} />}>
            <div className="flex flex-wrap items-center gap-2">
              <div className="w-40">
                <ActivityDatePicker
                  ariaLabel="Due date"
                  value={due === "" ? null : due}
                  placeholder="Due date"
                  onChange={(v) => setDue(v ?? "")}
                />
              </div>
              <div className="w-28">
                <TimePicker ariaLabel="Start time" value={startTime} onChange={setStartTime} />
              </div>
            </div>
          </ComposerFieldRow>

          <ComposerFieldRow icon={<CalendarClock className={ICON} />}>
            <div className="w-48">
              <Select
                ariaLabel="Priority"
                value={priority}
                onChange={setPriority}
                placeholder="No priority"
                options={[
                  { value: "", label: "No priority" },
                  ...ACTIVITY_PRIORITY_KEYS.map<SelectOption>((k) => ({
                    value: k,
                    label: ACTIVITY_PRIORITIES[k].name,
                  })),
                ]}
              />
            </div>
          </ComposerFieldRow>

          <ComposerFieldRow icon={<User className={ICON} />}>
            <Combobox
              ariaLabel="Contact person"
              value={personId}
              onChange={setPersonId}
              placeholder="Contact person"
              options={[
                { value: "", label: "None" },
                ...(peopleQ.data?.rows ?? []).map<ComboboxOption>((p) => ({
                  value: p.id,
                  label: p.name,
                  avatarName: p.name,
                })),
              ]}
            />
          </ComposerFieldRow>

          <ComposerFieldRow icon={<Building2 className={ICON} />}>
            <Combobox
              ariaLabel="Organization"
              value={orgId}
              onChange={setOrgId}
              placeholder="Organization"
              options={[
                { value: "", label: "None" },
                ...(orgsQ.data?.rows ?? []).map<ComboboxOption>((o) => ({
                  value: o.id,
                  label: o.name,
                })),
              ]}
            />
          </ComposerFieldRow>

          {error !== null && (
            <p
              role="alert"
              className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-red-700"
            >
              {error}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border px-3 py-1.5 text-sm transition-transform hover:bg-accent active:scale-[0.96]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={pending || (dueRequired && due === "")}
            className="rounded-md bg-action px-4 py-1.5 text-sm font-medium text-action-foreground transition-transform hover:opacity-90 active:not-disabled:scale-[0.96] disabled:opacity-50"
          >
            {pending ? "Saving..." : "Save"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
