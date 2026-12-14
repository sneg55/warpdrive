import { FALLBACK_ZONE } from "./localDayRange";

export function resolveDisplayZone(zone: string | null | undefined): string {
  if (zone === null || zone === undefined || zone === "") return FALLBACK_ZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return zone;
  } catch {
    return FALLBACK_ZONE;
  }
}
