import Link from "next/link";
import type React from "react";
import { ArchivedBadge } from "@/components/ArchivedBadge";
import { Badge } from "@/components/ui/Badge";
import { ARCHIVED_LABEL } from "@/constants/archivedLabel";
import { CONTACT_SIDEBAR_STRINGS } from "@/constants/contactSidebarStrings";
import type { PersonLeadRow } from "@/features/leads/leadsForPerson";

const strings = CONTACT_SIDEBAR_STRINGS.leads;

type LeadState = "converted" | "archived";

const STATE_LABELS: Record<LeadState, string> = {
  converted: strings.converted,
  archived: ARCHIVED_LABEL,
};

function leadState(lead: PersonLeadRow): LeadState | null {
  if (lead.convertedDealId !== null) return "converted";
  if (lead.archivedAt !== null) return "archived";
  return null;
}

export function LinkedLeadRow({ lead }: { lead: PersonLeadRow }): React.ReactNode {
  const state = leadState(lead);
  return (
    <li>
      <Link
        href={`/leads/${lead.id}`}
        aria-label={state === null ? undefined : `${lead.title}, ${STATE_LABELS[state]}`}
        className="group flex min-h-10 items-center justify-between gap-3 rounded px-1 py-1 text-sm transition-colors duration-150 hover:bg-accent motion-reduce:transition-none"
      >
        <span className="min-w-0 truncate text-primary group-hover:underline">{lead.title}</span>
        {state === "converted" && <Badge variant="secondary">{STATE_LABELS.converted}</Badge>}
        {state === "archived" && <ArchivedBadge />}
      </Link>
    </li>
  );
}
