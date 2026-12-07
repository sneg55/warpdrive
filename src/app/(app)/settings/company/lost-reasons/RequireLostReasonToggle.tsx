"use client";
import { useRouter } from "next/navigation";
import type React from "react";
import { useState } from "react";
import { useActionError } from "@/components/shell/ActionErrorProvider";
import { ToggleField } from "@/components/ui/ToggleField";
import { STRINGS } from "@/constants/strings";
import { setRequireLostReasonAction } from "@/features/settings/lostReasonActions";
import { useSyncedState } from "@/lib/useSyncedState";
import { readCsrfToken } from "@/utils/csrfCookie";

const S = STRINGS.settings;

export function RequireLostReasonToggle({ enabled }: { enabled: boolean }): React.ReactNode {
  const router = useRouter();
  const reportError = useActionError();
  const [checked, setChecked] = useSyncedState(enabled);
  const [pending, setPending] = useState(false);

  async function change(next: boolean): Promise<void> {
    setChecked(next);
    setPending(true);
    const r = await setRequireLostReasonAction({ enabled: next }, readCsrfToken());
    setPending(false);
    if (!r.ok) {
      setChecked(!next);
      reportError(r.error.id);
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-1 rounded-lg border bg-card p-4 shadow-sm">
      <ToggleField
        control="switch"
        label={S.requireLostReason}
        checked={checked}
        disabled={pending}
        onCheckedChange={(next) => void change(next)}
        className="text-sm font-medium"
      />
      <p className="text-sm text-muted-foreground">{S.requireLostReasonHelp}</p>
    </div>
  );
}
