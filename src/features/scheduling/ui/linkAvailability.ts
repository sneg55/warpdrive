import type { LinkListItem } from "../linkSummary";

export function canStillBeBooked(link: LinkListItem): boolean {
  return link.kind === "general" || (link.bookedFor === null && link.openCount !== 0);
}
