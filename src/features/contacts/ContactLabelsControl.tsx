"use client";
import { useRouter } from "next/navigation";
import type React from "react";
import { useState } from "react";
import { useActionError } from "@/components/shell/ActionErrorProvider";
import { updateOrgAction, updatePersonAction } from "@/features/contacts/actions";
import { CatalogLabelPicker } from "@/features/labels/CatalogLabelPicker";
import { LabelChip } from "@/features/labels/LabelChip";
import { resolveLabelChips } from "@/features/labels/resolveLabels";
import { trpc } from "@/lib/trpc-client";
import { useSyncedState } from "@/lib/useSyncedState";
import { readCsrfToken } from "@/utils/csrfCookie";

export function ContactLabelsControl({
  entityType,
  entityId,
  labels,
}: {
  entityType: "person" | "organization";
  entityId: string;
  labels: string[];
}): React.ReactNode {
  const router = useRouter();
  const reportError = useActionError();
  const [current, setCurrent] = useSyncedState<string[]>(labels);
  const [pending, setPending] = useState(false);

  const catalog = trpc.labels.listByTarget.useQuery({ target: entityType }).data ?? [];
  const chips = resolveLabelChips(catalog, current);

  async function onChange(next: string[]): Promise<void> {
    if (pending) return;
    setPending(true);
    setCurrent(next);
    const action = entityType === "person" ? updatePersonAction : updateOrgAction;
    const r = await action({ id: entityId, labels: next }, readCsrfToken());
    setPending(false);
    if (r.ok) {
      router.refresh();
      return;
    }
    setCurrent(labels);
    reportError(r.error);
  }

  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5">
      {chips.map((chip) => (
        <LabelChip key={chip.name} {...chip} />
      ))}
      <CatalogLabelPicker
        target={entityType}
        value={current}
        onChange={(next) => void onChange(next)}
      />
    </div>
  );
}
