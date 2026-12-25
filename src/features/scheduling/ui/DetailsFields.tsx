"use client";
import type React from "react";
import { Select } from "@/components/ui/Select";
import { ToggleField } from "@/components/ui/ToggleField";
import { VIDEO_MODE } from "@/constants/scheduling";
import { Field, LongTextField, TextField } from "./Field";
import { InviteeFieldsEditor } from "./InviteeFieldsEditor";
import type { VideoMode } from "./linkDraft";
import { SCHEDULER_STRINGS } from "./strings";
import type { LinkForm } from "./useLinkForm";
import type { ActivityTypeOption } from "./useLinkSeed";

const T = SCHEDULER_STRINGS.fields;

const VIDEO_OPTIONS = VIDEO_MODE.map((mode) => ({ value: mode, label: T.videoOptions[mode] }));

function isVideoMode(value: string): value is VideoMode {
  return VIDEO_MODE.some((mode) => mode === value);
}

export function DetailsFields({
  form,
  types,
}: {
  form: LinkForm;
  types: ActivityTypeOption[];
}): React.ReactNode {
  const { draft, change, problems } = form;
  const { fields } = problems;
  return (
    <div className="space-y-4">
      <TextField
        focusFirst
        label={T.meetingName}
        problem={fields.meetingName}
        value={draft.meetingName}
        onChange={(meetingName) => change({ meetingName })}
      />
      <div className="grid grid-cols-2 items-start gap-3">
        <TextField
          numeric
          label={T.duration}
          problem={fields.durationMinutes}
          value={draft.duration}
          onChange={(duration) => change({ duration })}
        />
        <Field label={T.activityType} problem={fields.activityTypeId}>
          {({ id, invalid, describedBy }) => (
            <Select
              id={id}
              ariaLabel={T.activityType}
              invalid={invalid}
              ariaDescribedBy={describedBy}
              placeholder={T.chooseType}
              value={draft.activityTypeId}
              onChange={(activityTypeId) => change({ activityTypeId })}
              options={types.map((type) => ({ value: type.id, label: type.name }))}
            />
          )}
        </Field>
      </div>
      <Field label={T.video} problem={undefined}>
        {({ id }) => (
          <Select
            id={id}
            ariaLabel={T.video}
            value={draft.videoMode}
            onChange={(videoMode) => {
              if (isVideoMode(videoMode)) change({ videoMode });
            }}
            options={VIDEO_OPTIONS}
          />
        )}
      </Field>
      {draft.videoMode === "fixed_url" && (
        <TextField
          label={T.videoUrl}
          hint={T.videoUrlHint}
          problem={fields.videoUrl}
          value={draft.videoUrl}
          onChange={(videoUrl) => change({ videoUrl })}
        />
      )}
      <TextField
        label={T.location}
        problem={fields.location}
        value={draft.location}
        onChange={(location) => change({ location })}
      />
      <LongTextField
        label={T.description}
        problem={fields.description}
        value={draft.description}
        onChange={(description) => change({ description })}
      />
      <TextField
        label={T.companyName}
        problem={fields.companyName}
        value={draft.companyName}
        onChange={(companyName) => change({ companyName })}
      />
      <LongTextField
        label={T.footer}
        problem={fields.footer}
        value={draft.footer}
        onChange={(footer) => change({ footer })}
      />
      <InviteeFieldsEditor
        fields={draft.inviteeFields}
        problems={problems.questions}
        onChange={(inviteeFields) => change({ inviteeFields })}
      />
      <div className="space-y-1">
        <ToggleField
          control="switch"
          label={T.emailCode}
          checked={draft.requiresEmailCode}
          onCheckedChange={(requiresEmailCode) => change({ requiresEmailCode })}
          className="text-sm font-medium"
        />
        <p className="text-sm text-muted-foreground">{T.emailCodeHint}</p>
      </div>
    </div>
  );
}
