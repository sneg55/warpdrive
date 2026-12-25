import { setTimeout as sleep } from "node:timers/promises";
import { MEET_POLL_ATTEMPTS, MEET_POLL_INTERVAL_MS } from "@/constants/scheduling";
import type { SchedulingDeps } from "../offered";
import type { CalendarClient, CalendarEvent } from "./client";

async function realWait(ms: number, signal: AbortSignal): Promise<void> {
  await sleep(ms, undefined, { signal });
}

export async function awaitConference(
  client: CalendarClient,
  written: CalendarEvent,
  a: { wait: SchedulingDeps["wait"]; finalAttempt: boolean },
  signal: AbortSignal,
): Promise<CalendarEvent> {
  let event = written;
  try {
    for (let read = 0; read < MEET_POLL_ATTEMPTS && event.conference === "pending"; read++) {
      await (a.wait ?? realWait)(MEET_POLL_INTERVAL_MS, signal);
      signal.throwIfAborted();
      const answer = await client.get(event.id, signal);
      if (!answer.ok) return event;
      event = answer.value;
    }
  } catch (error) {
    if (!(a.finalAttempt && signal.aborted)) throw error;
  }
  return event;
}
