"use client";
import type React from "react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { actionFailureMessage, settleAction } from "@/lib/actionFailure";
import { trpc } from "@/lib/trpc-client";
import { readCsrfToken } from "@/utils/csrfCookie";
import { resendUnsentAction } from "../actions";
import { RESEND_COPY } from "./failureCopy";
import { Notice } from "./Notice";
import { SCHEDULER_STRINGS } from "./strings";

const T = SCHEDULER_STRINGS.unsent;

export function UnsentBanner({
  count,
  onSent,
}: {
  count: number;
  onSent: () => void;
}): React.ReactNode {
  const utils = trpc.useUtils();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function sendAgain(): Promise<void> {
    setPending(true);
    setFailure(null);
    const result = await settleAction(() => resendUnsentAction(readCsrfToken()));
    if (!result.ok) setFailure(actionFailureMessage(RESEND_COPY, result.error));
    else if (result.value.failed > 0) setFailure(T.stillUnsent);
    else {
      toast.success(T.queued);
      onSent();
    }
    await utils.scheduling.unsent.invalidate();
    setPending(false);
  }

  return (
    <Notice
      tone="warning"
      action={
        <Button variant="outline" size="sm" disabled={pending} onClick={() => void sendAgain()}>
          {pending ? T.sending : T.sendAgain}
        </Button>
      }
    >
      <p>{T.message(count)}</p>
      {failure !== null && (
        <p role="alert" className="text-destructive">
          {failure}
        </p>
      )}
    </Notice>
  );
}
