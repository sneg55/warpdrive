"use client";
import { useRouter } from "next/navigation";
import type React from "react";
import { useState } from "react";
import { useActionError } from "@/components/shell/ActionErrorProvider";
import { ToggleField } from "@/components/ui/ToggleField";
import { useSyncedState } from "@/lib/useSyncedState";
import type { ClientError } from "@/types/actionResult";
import { readCsrfToken } from "@/utils/csrfCookie";

export function CompanySwitch({
  label,
  help,
  enabled,
  save,
}: {
  label: string;
  help: string;
  enabled: boolean;
  save: (
    input: { enabled: boolean },
    csrfToken: string | null,
  ) => Promise<{ ok: true } | { ok: false; error: ClientError }>;
}): React.ReactNode {
  const router = useRouter();
  const reportError = useActionError();
  const [checked, setChecked] = useSyncedState(enabled);
  const [pending, setPending] = useState(false);

  async function change(next: boolean): Promise<void> {
    setChecked(next);
    setPending(true);
    const r = await save({ enabled: next }, readCsrfToken());
    setPending(false);
    if (!r.ok) {
      setChecked(!next);
      reportError(r.error);
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-1 rounded-lg border bg-card p-4 shadow-sm">
      <ToggleField
        control="switch"
        label={label}
        checked={checked}
        disabled={pending}
        onCheckedChange={(next) => void change(next)}
        className="text-sm font-medium"
      />
      <p className="text-sm text-muted-foreground">{help}</p>
    </div>
  );
}
