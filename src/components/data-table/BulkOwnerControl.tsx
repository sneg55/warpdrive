"use client";

import { useId, useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Select } from "@/components/ui/Select";

export interface AssignableUser {
  id: string;
  name: string;
}

interface BulkOwnerControlProps {
  count: number;
  users: readonly AssignableUser[];
  title: (count: number, ownerName: string) => string;
  description: string;
  disabled?: boolean;
  triggerClassName?: string;
  onConfirm: (ownerId: string) => Promise<void>;
}

export function BulkOwnerControl({
  count,
  users,
  title,
  description,
  disabled = false,
  triggerClassName,
  onConfirm,
}: BulkOwnerControlProps): React.ReactNode {
  const [picked, setPicked] = useState<AssignableUser | null>(null);
  const [saving, setSaving] = useState(false);
  const triggerId = useId();

  function focusTrigger(event: Event): void {
    event.preventDefault();
    document.getElementById(triggerId)?.focus();
  }

  return (
    <>
      <Select
        id={triggerId}
        ariaLabel="Change owner"
        value=""
        onChange={(id) => setPicked(users.find((u) => u.id === id) ?? null)}
        placeholder="Change owner..."
        options={users.map((u) => ({ value: u.id, label: u.name }))}
        disabled={saving || disabled}
        triggerClassName={triggerClassName}
      />
      {picked !== null && (
        <ConfirmDialog
          open
          onCloseAutoFocus={focusTrigger}
          onOpenChange={(next) => {
            if (!next) setPicked(null);
          }}
          title={title(count, picked.name)}
          description={description}
          confirmLabel="Change owner"
          onConfirm={() => {
            setPicked(null);
            setSaving(true);
            void onConfirm(picked.id).finally(() => setSaving(false));
          }}
        />
      )}
    </>
  );
}
