"use client";
import type React from "react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ERROR_IDS } from "@/constants/errorIds";
import { STRINGS } from "@/constants/strings";
import type { MailLabelRow } from "@/db/schema/mailLabels";
import { LabelColorSelect } from "@/features/labels/LabelColorSelect";
import { settleAction } from "@/lib/actionFailure";
import { readCsrfToken } from "@/utils/csrfCookie";
import { MAIL_LABEL_NAME_MAX } from "./mailLabelLimits";
import { updateMailLabelAction } from "./mailLabelsActions";

export type EditableMailLabel = Pick<MailLabelRow, "id" | "name" | "color">;

interface MailLabelEditFormProps {
  label: EditableMailLabel;
  onSaved: () => Promise<void>;
  onGone: () => Promise<void>;
  onCancel: () => void;
}

export function MailLabelEditForm({
  label,
  onSaved,
  onGone,
  onCancel,
}: MailLabelEditFormProps): React.ReactNode {
  const [name, setName] = useState(label.name);
  const [color, setColor] = useState(label.color);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save(): Promise<void> {
    setSaving(true);
    setError(null);
    const result = await settleAction(() =>
      updateMailLabelAction(readCsrfToken(), { id: label.id, name, color }),
    );
    if (!result.ok && result.error.id === ERROR_IDS.GMAIL_MAIL_LABEL_NOT_FOUND) {
      await onGone();
      return;
    }
    if (!result.ok) {
      setSaving(false);
      setError(
        result.error.id === ERROR_IDS.GMAIL_MAIL_LABEL_NAME_TAKEN
          ? STRINGS.inbox.errorLabelNameTaken
          : STRINGS.inbox.errorUpdateLabel,
      );
      return;
    }
    await onSaved();
  }

  return (
    <form
      className="flex flex-col gap-2 p-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Input
        autoFocus
        aria-label={STRINGS.inbox.labelName}
        value={name}
        maxLength={MAIL_LABEL_NAME_MAX}
        onChange={(e) => setName(e.target.value)}
      />
      <LabelColorSelect
        ariaLabel={STRINGS.inbox.labelColor}
        value={color}
        onChange={(next) => setColor(next)}
      />
      {error !== null && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {STRINGS.inbox.cancelLabelEdit}
        </Button>
        <Button type="submit" size="sm" disabled={saving || name.trim() === ""}>
          {STRINGS.inbox.saveLabel}
        </Button>
      </div>
    </form>
  );
}
