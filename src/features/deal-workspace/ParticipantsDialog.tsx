"use client";
import { Trash2 } from "lucide-react";
import Link from "next/link";
import type React from "react";
import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SHORT_MONTH_DATE_FORMAT } from "@/constants/dateFormats";
import { formatUserName } from "@/features/identity/formatUserName";
import { useInterfacePrefs } from "@/features/identity/InterfacePrefsProvider";
import { formatDateTime } from "@/lib/formatDateTime";
import { useViewerZone } from "@/lib/useViewerZone";
import { displayPhone } from "@/utils/phone";
import { ParticipantLinkField } from "./ParticipantLinkField";
import type { useParticipants } from "./useParticipants";

export function ParticipantsDialog({
  open,
  onOpenChange,
  title,
  orgId,
  data,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  orgId: string | null;
  data: ReturnType<typeof useParticipants>;
}): React.ReactNode {
  const zone = useViewerZone();
  const { usPhoneFormat } = useInterfacePrefs();
  const { participants, add, remove, createAndAdd } = data;
  const [removeError, setRemoveError] = useState<string | null>(null);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>Participants ({title})</DialogTitle>
        </DialogHeader>

        {open && (
          <ParticipantLinkField
            linked={participants.map((p) => ({ id: p.personId, name: p.name }))}
            orgId={orgId}
            onPick={(pick) => (pick.kind === "existing" ? add(pick.id) : createAndAdd(pick.name))}
          />
        )}
        {removeError !== null && (
          <p role="alert" className="text-xs text-destructive">
            {removeError}
          </p>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-2 pr-3 font-medium">Name</th>
                <th className="py-2 pr-3 font-medium">Organization</th>
                <th className="py-2 pr-3 font-medium">Email</th>
                <th className="py-2 pr-3 font-medium">Phone</th>
                <th className="py-2 pr-3 font-medium">Closed deals</th>
                <th className="py-2 pr-3 font-medium">Open deals</th>
                <th className="py-2 pr-3 font-medium">Next activity date</th>
                <th className="py-2 pr-3 font-medium">Owner</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {participants.map((p) => (
                <tr key={p.personId} className="border-b last:border-b-0">
                  <td className="py-2 pr-3">
                    <Link
                      href={`/contacts/people/${p.personId}`}
                      className="font-semibold text-primary hover:underline"
                    >
                      {p.name}
                    </Link>
                  </td>
                  <td className="py-2 pr-3">{p.orgName ?? "-"}</td>
                  <td className="py-2 pr-3">{p.primaryEmail ?? "-"}</td>
                  <td className="py-2 pr-3">
                    {p.phone === null ? "-" : displayPhone(p.phone, usPhoneFormat)}
                  </td>
                  <td className="py-2 pr-3 tabular-nums">{p.closedDeals}</td>
                  <td className="py-2 pr-3 tabular-nums">{p.openDeals}</td>
                  <td className="py-2 pr-3">
                    {p.nextActivityAt !== null && zone !== null
                      ? formatDateTime(p.nextActivityAt, zone, SHORT_MONTH_DATE_FORMAT)
                      : "-"}
                  </td>
                  <td className="py-2 pr-3">
                    {p.ownerName !== null ? formatUserName(p.ownerName) : "-"}
                  </td>
                  <td className="py-2 text-right">
                    {p.isPrimary && !p.isExplicit ? (
                      <span className="text-xs text-muted-foreground">Deal contact</span>
                    ) : (
                      <button
                        type="button"
                        aria-label={`Remove ${p.name}`}
                        onClick={() => void remove(p.personId).then(setRemoveError)}
                        className="rounded p-1 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {participants.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-4 text-center text-muted-foreground">
                    No participants yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </DialogContent>
    </Dialog>
  );
}
