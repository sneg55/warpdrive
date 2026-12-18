import { HEALTH_PATH, PROXY_OUTAGE_STATUSES } from "@/constants/restart";

export type HealthReading = "up" | "restarting" | "unreachable";

export function readHealth(status: number, contentType: string | null): HealthReading {
  if (!PROXY_OUTAGE_STATUSES.includes(status)) return "up";
  if (contentType?.includes("json") === true) return "up";
  return "restarting";
}

export async function probeHealth(signal: AbortSignal): Promise<HealthReading> {
  try {
    const res = await fetch(HEALTH_PATH, { cache: "no-store", signal });
    return readHealth(res.status, res.headers.get("content-type"));
  } catch {
    return "unreachable";
  }
}
