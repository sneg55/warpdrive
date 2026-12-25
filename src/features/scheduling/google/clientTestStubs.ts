import { vi } from "vitest";
import type { EventBody } from "./client";

export const range = {
  start: new Date("2027-01-04T09:00:00.000Z"),
  end: new Date("2027-01-04T17:00:00.000Z"),
};

export const body: EventBody = {
  summary: "Intro: Jane and Sam",
  description: "Manage: https://crm.example.com/booking/abc",
  location: "Room 1",
  start: new Date("2027-01-04T10:00:00.000Z"),
  end: new Date("2027-01-04T10:30:00.000Z"),
  attendeeEmail: "jane@example.com",
  attendeeName: "Jane",
  meetRequestId: "booking-1",
};

export function reply(status: number, payload?: unknown) {
  const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(() =>
    Promise.resolve(
      payload === undefined
        ? new Response(null, { status })
        : new Response(JSON.stringify(payload), { status }),
    ),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

export const event = (extra: Record<string, unknown> = {}) => ({
  id: "ev1",
  status: "confirmed",
  ...extra,
});
