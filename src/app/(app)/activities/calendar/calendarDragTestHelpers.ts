import { act, fireEvent } from "@testing-library/react";
import type { CalendarActivity } from "@/features/activities/calendar";
import { HOUR_HEIGHT_PX } from "@/features/activities/weekAgenda";

export const DAY_WIDTH_PX = 100;
export const dayIsos = [13, 14, 15, 16, 17, 18, 19].map((d) => `2026-07-${d}`);
export const WEDNESDAY = "Wednesday 15 July 2026";
export const FRIDAY = "Friday 17 July 2026";

export function mk(over: Partial<CalendarActivity> = {}): CalendarActivity {
  return {
    id: "a1",
    subject: "Call",
    dueAt: new Date(2026, 6, 15, 9, 0),
    allDay: false,
    endAt: null,
    durationMinutes: 60,
    typeKey: "call",
    done: false,
    dealId: null,
    personId: null,
    orgId: null,
    overdue: false,
    ownerName: null,
    ...over,
  };
}

export function rectOf(this: Element): DOMRect {
  if (this.getAttribute("role") !== "group") {
    return new DOMRect(2 * DAY_WIDTH_PX, 9 * HOUR_HEIGHT_PX, DAY_WIDTH_PX, HOUR_HEIGHT_PX);
  }
  const lane = this.hasAttribute("data-all-day-lane");
  const siblings = Array.from(this.parentElement?.querySelectorAll('[role="group"]') ?? []);
  const left = siblings.indexOf(this) * DAY_WIDTH_PX;
  return lane
    ? new DOMRect(left, 9 * HOUR_HEIGHT_PX, DAY_WIDTH_PX, HOUR_HEIGHT_PX)
    : new DOMRect(left, 0, DAY_WIDTH_PX, 24 * HOUR_HEIGHT_PX);
}

const GRAB = { x: 250, y: 450 };

function pointerAt(dx: number, dy: number) {
  return { clientX: GRAB.x + dx, clientY: GRAB.y + dy, button: 0, isPrimary: true };
}

function settled(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export async function hold(el: Element, dx: number, dy: number): Promise<void> {
  await act(async () => {
    fireEvent.pointerDown(el, pointerAt(0, 0));
    await Promise.resolve();
  });
  for (const share of [0.5, 1]) {
    await act(async () => {
      fireEvent.pointerMove(document, pointerAt(dx * share, dy * share));
      await settled();
    });
  }
}

export async function drag(el: Element, dx: number, dy: number): Promise<void> {
  await hold(el, dx, dy);
  await act(async () => {
    fireEvent.pointerUp(document, pointerAt(dx, dy));
    await settled();
  });
}

export async function press(el: Element, code: string): Promise<void> {
  await act(async () => {
    fireEvent.keyDown(el, { code });
    await settled();
  });
}
