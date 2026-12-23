import Link from "next/link";
import type React from "react";
import { Badge } from "@/components/ui/Badge";
import { CONTACT_SIDEBAR_STRINGS } from "@/constants/contactSidebarStrings";
import type { PersonLeadRow } from "@/features/leads/leadsForPerson";

const strings = CONTACT_SIDEBAR_STRINGS.leads;

function leadState(lead: PersonLeadRow): string | null {
  if (lead.convertedDealId !== null) return strings.converted;
  if (lead.archivedAt !== null) return strings.archived;
  return null;
}

export function LinkedLeadRow({ lead }: { lead: PersonLeadRow }): React.ReactNode {
  const state = leadState(lead);
  return (
    <li>
      <Link
        href={`/leads/${lead.id}`}
        aria-label={state === null ? undefined : `${lead.title}, ${state}`}
        className="group flex min-h-10 items-center justify-between gap-3 rounded px-1 py-1 text-sm transition-colors duration-150 hover:bg-accent motion-reduce:transition-none"
      >
        <span className="min-w-0 truncate text-primary group-hover:underline">{lead.title}</span>
        {state !== null && <Badge variant="secondary">{state}</Badge>}
      </Link>
    </li>
  );
}
