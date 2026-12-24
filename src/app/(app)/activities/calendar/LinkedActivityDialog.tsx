"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type React from "react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ACTIVITY_LINK_PARAM } from "@/constants/activityLink";
import { STRINGS } from "@/constants/strings";
import { ActivityEditModal } from "@/features/activities/ActivityEditModal";
import { followUpLinksOf, useFollowUpAfterDone } from "@/features/activities/followUpAfterDone";
import type { EditableActivity } from "@/features/activities/getForEdit";
import { useViewerZone } from "@/lib/useViewerZone";

function followUpLinks(activity: EditableActivity) {
  return followUpLinksOf({
    ...activity,
    personId: activity.personName === null ? null : activity.personId,
    orgId: activity.orgName === null ? null : activity.orgId,
  });
}

export function LinkedActivityDialog({
  activity,
}: {
  activity: EditableActivity | null;
}): React.ReactNode {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const promptAfterDone = useFollowUpAfterDone();
  const [closed, setClosed] = useState(false);
  const zone = useViewerZone();

  function close(): void {
    setClosed(true);
    const rest = new URLSearchParams(searchParams);
    rest.delete(ACTIVITY_LINK_PARAM);
    router.replace(rest.size === 0 ? pathname : `${pathname}?${rest}`, { scroll: false });
  }

  if (closed) return null;
  if (activity === null) {
    return (
      <Dialog open onOpenChange={(open) => !open && close()}>
        <DialogContent aria-describedby={undefined} className="max-w-sm bg-card">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">
              {STRINGS.calendar.linkedGone}
            </DialogTitle>
          </DialogHeader>
          <Button variant="outline" size="sm" className="justify-self-end" onClick={close}>
            {STRINGS.calendar.linkedGoneClose}
          </Button>
        </DialogContent>
      </Dialog>
    );
  }
  if (zone === null) return null;
  return (
    <ActivityEditModal
      activity={{ ...activity, dueAtIso: activity.dueAt }}
      onClose={close}
      onSaved={() => router.refresh()}
      onMarkedDone={() => {
        if (promptAfterDone(followUpLinks(activity), () => router.refresh())) close();
      }}
    />
  );
}
