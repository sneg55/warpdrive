import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type React from "react";
import { vi } from "vitest";
import { makeQueryClient } from "@/lib/queryClient";
import type { PublicBookingView, PublicLinkView } from "../../publicView";

export const TOKEN = "t".repeat(43);
export const MANAGE_TOKEN = "m".repeat(43);
export const OPEN_WINDOW = { start: "2030-01-07T12:00:00.000Z", end: "2030-02-20T00:00:00.001Z" };

export const NINE = "2030-01-08T08:00:00.000Z";
export const TEN = "2030-01-08T09:00:00.000Z";
export const LATE = "2030-01-09T23:30:00.000Z";

export const linkView: PublicLinkView = {
  hostName: "Nick Sawinyh",
  meetingName: "Intro call",
  durationMinutes: 30,
  description: "First line\nSecond line",
  location: null,
  companyName: "Acme",
  footer: "See you soon",
  videoMode: "google_meet",
  requiresEmailCode: false,
  inviteeFields: [
    { id: "size", label: "Company size", required: true },
    { id: "topic", label: "Topic", required: false },
  ],
};

export const bookingView: PublicBookingView = {
  meetingName: "Intro call",
  hostName: "Nick Sawinyh",
  hostIsTold: true,
  startsAt: NINE,
  endsAt: "2030-01-08T08:30:00.000Z",
  inviteeEmail: "jane@example.com",
  managePath: `/booking/${MANAGE_TOKEN}`,
  canReschedule: true,
  canCancel: true,
  cancelled: false,
};

export interface SentRequest {
  method: string;
  path: string;
  query: Record<string, string>;
  body: Record<string, unknown> | null;
}

type Answer = (request: SentRequest) => Response | Promise<Response>;

const json = (value: unknown, status: number): Response => Response.json(value, { status });
export const slotsAnswer =
  (slots: string[]): Answer =>
  () =>
    json({ ok: true, slots }, 200);
export const bookedAnswer =
  (booking: PublicBookingView = bookingView): Answer =>
  () =>
    json({ ok: true, booking }, 200);
export const doneAnswer: Answer = () => json({ ok: true }, 200);
export const refusal =
  (id: string, status: number): Answer =>
  () =>
    json({ ok: false, error: { id } }, status);
export const networkDown: Answer = () => Promise.reject(new TypeError("Failed to fetch"));

export function stubApi(first: { slots: Answer; write?: Answer }) {
  const answers = { write: networkDown, ...first };
  const sent: SentRequest[] = [];
  vi.stubGlobal("fetch", (input: string, init: RequestInit = {}) => {
    const url = new URL(input, "http://localhost");
    const method = init.method ?? "GET";
    const body =
      typeof init.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    const query = Object.fromEntries(url.searchParams);
    const request: SentRequest = { method, path: url.pathname, query, body };
    sent.push(request);
    return Promise.resolve(method === "GET" ? answers.slots(request) : answers.write(request));
  });
  return {
    answers,
    sent,
    reads: () => sent.filter((request) => request.method === "GET"),
    writes: () => sent.filter((request) => request.method === "POST"),
  };
}

export function renderPage(page: React.ReactNode) {
  const queryClient = makeQueryClient();
  return render(<QueryClientProvider client={queryClient}>{page}</QueryClientProvider>);
}

export async function press(name: string | RegExp): Promise<void> {
  await userEvent.click(await screen.findByRole("button", { name }));
}

export async function pickTime(day: RegExp, time: string): Promise<void> {
  await press(day);
  await press(time);
}

export async function fillForm(): Promise<void> {
  await userEvent.type(await screen.findByLabelText(/^Name/), "Jane Doe");
  await userEvent.type(screen.getByLabelText(/^Email/), "jane@example.com");
  await userEvent.type(screen.getByLabelText(/^Company size/), "50");
}

export const formValues = () =>
  screen.getAllByRole("textbox").map((box) => (box as HTMLInputElement).value);

export const FILLED = ["Jane Doe", "jane@example.com", "50", ""];

export async function travel(direction: "back" | "forward"): Promise<void> {
  await act(async () => {
    const arrived = new Promise((resolve) => {
      window.addEventListener("popstate", resolve, { once: true });
      setTimeout(resolve, 500);
    });
    window.history[direction]();
    await arrived;
  });
}

export const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
