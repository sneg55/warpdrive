"use client";

import { useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Select } from "@/components/ui/Select";
import { BULK_OWNER_DESCRIPTION, bulkOwnerTitle } from "./bulkOwnerCopy";

export interface AssignableUser {
  id: string;
  name: string;
}

interface BulkOwnerControlProps {
  count: number;
  users: readonly AssignableUser[];
  onConfirm: (ownerId: string) => Promise<void>;
}

export function BulkOwnerControl({
  count,
  users,
  onConfirm,
}: BulkOwnerControlProps): React.ReactNode {
  const [picked, setPicked] = useState<AssignableUser | null>(null);
  const [saving, setSaving] = useState(false);

  return (
    <>
      <Select
        ariaLabel="Change owner"
        value=""
        onChange={(id) => setPicked(users.find((u) => u.id === id) ?? null)}
        placeholder="Change owner..."
        options={users.map((u) => ({ value: u.id, label: u.name }))}
        disabled={saving}
      />
      {picked !== null && (
        <ConfirmDialog
          open
          onOpenChange={(next) => {
            if (!next) setPicked(null);
          }}
          title={bulkOwnerTitle(count, picked.name)}
          description={BULK_OWNER_DESCRIPTION}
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
