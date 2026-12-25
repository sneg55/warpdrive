"use client";
import type React from "react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { BLOCK_CLASS } from "@/features/observability/replayMasking";
import { useCopyToClipboard } from "@/lib/clipboard/useCopyToClipboard";
import { cn } from "@/lib/utils";
import { useSchedulerOn } from "./SchedulerOnProvider";
import { ShareLinkMenu } from "./ShareLinkMenu";
import { ShareNotice } from "./ShareNotice";
import { SCHEDULER_STRINGS } from "./strings";

const T = SCHEDULER_STRINGS.share;

export function RecordShareButton({
  dealId,
  personId,
}: {
  dealId: string | null;
  personId: string | null;
}): React.ReactNode {
  const { copy } = useCopyToClipboard();
  const [uncopied, setUncopied] = useState<string | null>(null);
  const schedulerOn = useSchedulerOn();

  async function deliver(url: string): Promise<void> {
    const result = await copy(url);
    setUncopied(result.ok ? null : url);
    if (result.ok) toast.success(dealId === null ? T.copiedForPerson : T.copiedForDeal);
  }

  if (!schedulerOn) return null;
  return (
    <ShareNotice
      open={uncopied !== null}
      onDismiss={() => setUncopied(null)}
      anchor={
        <ShareLinkMenu
          appearance={dealId === null ? "person" : "deal"}
          dealId={dealId}
          personId={personId}
          onPicked={(link) => void deliver(link.url)}
          onOpen={() => setUncopied(null)}
        />
      }
    >
      <p role="alert">{T.copyFailed}</p>
      <p className={cn("select-all break-all font-mono text-xs", BLOCK_CLASS)}>{uncopied}</p>
      <Button size="sm" onClick={() => uncopied !== null && void deliver(uncopied)}>
        {T.copy}
      </Button>
    </ShareNotice>
  );
}
