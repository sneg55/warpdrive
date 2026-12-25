"use client";
import { CalendarClock, Clock, Link2, MapPin, StickyNote, User, Users, Video } from "lucide-react";
import type React from "react";
import { Input } from "@/components/ui/Input";
import { Select, type SelectOption } from "@/components/ui/Select";
import { ACTIVITY_PRIORITIES, ACTIVITY_PRIORITY_KEYS } from "@/constants/activityPriorities";
import { FIELD_INPUT as FIELD } from "@/constants/formStyles";
import { useComposeInitialFocus } from "@/features/compose/useComposeInitialFocus";
import { RichTextBody } from "@/features/email/composer/RichTextBodyLazy";
import { stripPastedStyles } from "@/features/email/composer/stripPastedStyles";
import { ComposerDisclosureField } from "./ComposerDisclosureField";
import { ComposerFieldRow } from "./ComposerFieldRow";
import { ComposerFooter } from "./ComposerFooter";
import { DateRangeRow } from "./DateRangeRow";
import { FreeBusyIndicator } from "./FreeBusyIndicator";
import { LinkChips } from "./LinkChips";
import { GuestsField, OwnerField } from "./LinkedPeopleFields";
import { TypeIconRail } from "./TypeIconRail";
import { type ActivityComposerProps, useActivityComposer } from "./useActivityComposer";
import { VideoCallField } from "./VideoCallField";

const ICON = "h-4 w-4";

const NO_PRIORITY_LABEL = "No priority";

export function ActivityComposerInline(props: ActivityComposerProps): React.ReactNode {
  const subjectRef = useComposeInitialFocus<HTMLInputElement>();
  const {
    subjectValue,
    setSubject,
    setSubjectEdited,
    types,
    effectiveTypeId,
    setTypeId,
    startDate,
    setStartDate,
    startTime,
    setStartTime,
    endTime,
    setEndTime,
    endDate,
    setEndDate,
    busy,
    priority,
    setPriority,
    participantOptions,
    participants,
    setParticipants,
    location,
    setLocation,
    videoCallUrl,
    setVideoCallUrl,
    note,
    setNote,
    noteRewrittenByEditor,
    owners,
    ownerId,
    setOwnerId,
    linkTargets,
    links,
    setLink,
    error,
    done,
    setDone,
    pending,
    submit,
    duplicate,
  } = useActivityComposer(props);

  return (
    <div className="flex flex-col gap-3 p-2 text-sm">
      <Input
        ref={subjectRef}
        data-compose-primary="activity"
        aria-label="Subject"
        value={subjectValue}
        onChange={(e) => {
          setSubject(e.target.value);
          setSubjectEdited(true);
        }}
        placeholder="Subject"
        className="w-full rounded-md border px-3 py-2 text-display font-medium outline-none focus:border-primary focus:ring-1 focus:ring-primary placeholder:text-muted-foreground"
      />
      <TypeIconRail types={types} value={effectiveTypeId} onChange={setTypeId} />

      <ComposerFieldRow icon={<Clock className={ICON} />}>
        <div className="flex flex-wrap items-center gap-2">
          <DateRangeRow
            startDate={startDate}
            onStartDate={setStartDate}
            startTime={startTime}
            onStartTime={setStartTime}
            endTime={endTime}
            onEndTime={setEndTime}
            endDate={endDate}
            onEndDate={setEndDate}
            assigneeId={ownerId}
          />
          <FreeBusyIndicator busy={busy} />
        </div>
      </ComposerFieldRow>

      <ComposerFieldRow icon={<CalendarClock className={ICON} />}>
        <div className="w-48">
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
      </ComposerFieldRow>

      <ComposerFieldRow icon={<Users className={ICON} />} iconAlign="top">
        <GuestsField
          participantOptions={participantOptions}
          participants={participants}
          onParticipants={setParticipants}
        />
      </ComposerFieldRow>

      <ComposerFieldRow icon={<MapPin className={ICON} />}>
        <ComposerDisclosureField label="Location" hasValue={location !== ""}>
          <input
            aria-label="Location"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Add location"
            className={FIELD}
          />
        </ComposerDisclosureField>
      </ComposerFieldRow>

      <ComposerFieldRow icon={<Video className={ICON} />}>
        <ComposerDisclosureField label="Video call" hasValue={videoCallUrl !== ""}>
          <VideoCallField value={videoCallUrl} onChange={setVideoCallUrl} />
        </ComposerDisclosureField>
      </ComposerFieldRow>

      <ComposerFieldRow icon={<StickyNote className={ICON} />} iconAlign="top">
        <div data-testid="note-surface" className="overflow-hidden rounded-md border bg-warning/10">
          <RichTextBody
            html={note}
            onChange={setNote}
            onReady={noteRewrittenByEditor}
            contentClassName="bg-transparent"
            transformPastedHTML={stripPastedStyles}
          />
        </div>
      </ComposerFieldRow>

      <ComposerFieldRow icon={<User className={ICON} />}>
        <OwnerField owners={owners} ownerId={ownerId} onOwner={setOwnerId} />
      </ComposerFieldRow>

      <ComposerFieldRow icon={<Link2 className={ICON} />} iconAlign="top">
        <LinkChips targets={linkTargets} value={links} onChange={setLink} />
      </ComposerFieldRow>

      {error !== null && (
        <p
          role="alert"
          className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-red-700"
        >
          {error}
        </p>
      )}

      <ComposerFooter
        done={done}
        onDone={setDone}
        pending={pending}
        onDuplicate={duplicate}
        onCancel={() => props.onCancel?.()}
        onSave={() => void submit()}
      />
    </div>
  );
}
