"use client";
import type React from "react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import {
  CUSTOM_FIELD_NAME_MAX,
  type CustomFieldTarget,
  type CustomFieldType,
} from "@/constants/customFieldTypes";
import { ERROR_IDS } from "@/constants/errorIds";
import {
  CREATE_FIELD_OPTION_LIMIT,
  CREATE_FIELD_OPTION_TYPES,
  CREATE_FIELD_TYPES,
} from "@/constants/importCreateField";
import { STRINGS } from "@/constants/strings";
import { createDefAction } from "@/features/custom-fields/actions";
import { prefillOptionLabels } from "@/features/import/fieldOptionsPrefill";
import { ENTITY_LABELS } from "@/features/import/importFields";
import { deniedContent } from "@/features/permissions/deniedMessage";
import { trpc } from "@/lib/trpc-client";
import type { CustomFieldDef } from "@/types/customFields";
import type { Denial } from "@/types/denial";
import { readCsrfToken } from "@/utils/csrfCookie";
import { createFieldErrorMessage, optionLabelsFromText } from "./createFieldForm";

const IMP = STRINGS.settings.importer;
const typeLabel = (type: CustomFieldType): string => type.replaceAll("_", " ");
const TYPE_OPTIONS = CREATE_FIELD_TYPES.map((type) => ({ value: type, label: typeLabel(type) }));

function optionsHint(values: {
  isError: boolean;
  isLoading: boolean;
  data?: { truncated: boolean } | undefined;
  error?: { message: string; data?: { denial?: Denial } | null } | null;
}): string {
  if (values.isError) {
    if (values.error?.message === ERROR_IDS.PERM_DENIED) {
      return deniedContent(values.error.data?.denial).body;
    }
    return IMP.createFieldOptionsLoadFailed;
  }
  if (values.isLoading) return IMP.createFieldOptionsLoading;
  if (values.data?.truncated === true) {
    return IMP.createFieldOptionsTruncated(CREATE_FIELD_OPTION_LIMIT);
  }
  return IMP.createFieldOptionsHint;
}

export interface CreateFieldDialogProps {
  batchId: string;
  header: string;
  target: CustomFieldTarget;
  onCancel: () => void;
  onCreated: (def: CustomFieldDef) => void;
}

export function CreateFieldDialog({
  batchId,
  header,
  target,
  onCancel,
  onCreated,
}: CreateFieldDialogProps): React.ReactNode {
  const nameId = useId();
  const optionsId = useId();
  const [name, setName] = useState(header.slice(0, CUSTOM_FIELD_NAME_MAX));
  const [type, setType] = useState<CustomFieldType>("text");
  const [editedOptions, setEditedOptions] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const hasOptions = CREATE_FIELD_OPTION_TYPES.has(type);
  const values = trpc.import.columnValues.useQuery(
    { batchId, header, splitMultiOption: type === "multi_option" },
    { enabled: hasOptions, staleTime: Number.POSITIVE_INFINITY },
  );
  const prefilled = prefillOptionLabels(values.data?.values ?? [], type, CREATE_FIELD_OPTION_LIMIT);
  const optionsText = editedOptions ?? prefilled.join("\n");

  async function save(): Promise<void> {
    setError(null);
    const trimmed = name.trim();
    if (trimmed === "") {
      setError(IMP.createFieldNameRequired);
      return;
    }
    const labels = hasOptions ? optionLabelsFromText(optionsText) : [];
    if (hasOptions && labels.length === 0) {
      setError(IMP.createFieldOptionsRequired);
      return;
    }
    const options = hasOptions
      ? labels.map((label) => ({ id: crypto.randomUUID(), label }))
      : undefined;
    setSaving(true);
    const r = await createDefAction(
      { targetEntity: target, type, name: trimmed, options },
      readCsrfToken(),
    ).catch(() => null);
    setSaving(false);
    if (r === null) setError(IMP.createFieldFailed);
    else if (r.ok) onCreated(r.value);
    else setError(createFieldErrorMessage(r.error));
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) onCancel();
      }}
    >
      <DialogContent aria-describedby={undefined} className="max-w-md">
        <DialogHeader>
          <DialogTitle>{IMP.createFieldTitle}</DialogTitle>
        </DialogHeader>
        <label className="block text-sm" htmlFor={nameId}>
          <span className="mb-1 block font-medium">{IMP.createFieldName}</span>
          <Input
            id={nameId}
            value={name}
            maxLength={CUSTOM_FIELD_NAME_MAX}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <div className="flex gap-4 text-sm">
          <div className="min-w-0 flex-1">
            <span className="mb-1 block font-medium">{IMP.createFieldType}</span>
            <Select
              ariaLabel={IMP.createFieldType}
              value={type}
              onChange={(value) => {
                setType(value as CustomFieldType);
                setEditedOptions(null);
              }}
              options={TYPE_OPTIONS}
            />
          </div>
          <div className="shrink-0">
            <span className="mb-1 block font-medium">{IMP.createFieldEntity}</span>
            <p className="py-2">{ENTITY_LABELS[target]}</p>
          </div>
        </div>
        {hasOptions && (
          <div className="text-sm">
            <label className="mb-1 block font-medium" htmlFor={optionsId}>
              {IMP.createFieldOptions}
            </label>
            <Textarea
              id={optionsId}
              rows={6}
              value={optionsText}
              onChange={(e) => setEditedOptions(e.target.value)}
            />
            <p className="mt-1 text-xs text-muted-foreground">{optionsHint(values)}</p>
          </div>
        )}
        {error !== null && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" size="sm" disabled={saving} onClick={onCancel}>
            {IMP.createFieldCancel}
          </Button>
          <Button size="sm" disabled={saving} onClick={() => void save()}>
            {saving ? IMP.createFieldSaving : IMP.createFieldSave}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
