import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import type { LinkListItem } from "../linkSummary";

export const MEETING_TYPE = "00000000-0000-4000-8000-000000000001";
export const CALL_TYPE = "00000000-0000-4000-8000-000000000002";
export const LINK_ID = "00000000-0000-4000-8000-0000000000aa";
export const BOOKING_URL = `https://crm.test/book/${"t".repeat(43)}`;

interface Answer {
  data?: unknown;
  isError?: boolean;
  error?: { message: string };
}

const settled = () => vi.fn(() => Promise.resolve());

const usual = (): Record<string, Answer> => ({
  links: { data: [] },
  link: {},
  linkDefaults: { data: { companyName: "Acme" } },
  connection: { data: { state: "ready", problem: null } },
  unsent: { data: { count: 0 } },
  ownerBusy: { data: { warpdrive: [], google: [], problem: null } },
  listTypes: {
    data: [
      { id: CALL_TYPE, key: "call", name: "Call" },
      { id: MEETING_TYPE, key: "meeting", name: "Meeting" },
    ],
  },
});

export const server = {
  answers: usual(),
  invalidate: { links: settled(), link: settled(), unsent: settled() },
  refetch: settled(),
  asked: vi.fn<(name: string, input: unknown) => void>(),
  staleTimes: new Map<string, number | undefined>(),
};

export function resetServer(): void {
  server.answers = usual();
  server.invalidate = { links: settled(), link: settled(), unsent: settled() };
  server.refetch = settled();
  server.asked.mockReset();
  server.staleTimes.clear();
}

const query = (name: string) => ({
  useQuery: (
    input?: unknown,
    options?: { enabled?: boolean; initialData?: unknown; staleTime?: number },
  ) => {
    server.staleTimes.set(name, options?.staleTime);
    const answer = server.answers[name] ?? {};
    if (options?.enabled !== false) server.asked(name, input);
    const data = answer.data ?? options?.initialData;
    const isError = answer.isError === true;
    return {
      data,
      isError,
      error: answer.error ?? null,
      isPending: data === undefined && !isError,
      isFetching: false,
      refetch: server.refetch,
    };
  },
});

const ownerBusy = (input: unknown) => query("ownerBusy").useQuery(input);

export const trpcMock = {
  trpc: {
    useQueries: (build: (t: { scheduling: { ownerBusy: typeof ownerBusy } }) => unknown[]) =>
      build({ scheduling: { ownerBusy } }),
    useUtils: () => ({
      scheduling: {
        links: { invalidate: () => server.invalidate.links() },
        link: { invalidate: () => server.invalidate.link() },
        unsent: { invalidate: () => server.invalidate.unsent() },
      },
    }),
    scheduling: {
      links: query("links"),
      link: query("link"),
      linkDefaults: query("linkDefaults"),
      connection: query("connection"),
      unsent: query("unsent"),
    },
    activities: { listTypes: query("listTypes") },
  },
};

export function stubBrowserApis(): void {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
  global.ResizeObserver = class {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  };
}

export function linkItem(patch: Partial<LinkListItem> = {}): LinkListItem {
  return {
    id: LINK_ID,
    kind: "general",
    meetingName: "Intro call",
    durationMinutes: 30,
    videoMode: "google_meet",
    hoursSummary: "Mon to Fri 09:00-17:00",
    timeZone: "Asia/Tokyo",
    offeredCount: null,
    openCount: null,
    bookedFor: null,
    url: BOOKING_URL,
    ...patch,
  };
}

export function specificItem(patch: Partial<LinkListItem> = {}): LinkListItem {
  return linkItem({
    kind: "specific",
    meetingName: "Pricing review",
    hoursSummary: null,
    timeZone: null,
    offeredCount: 3,
    openCount: 3,
    ...patch,
  });
}

export async function press(name: string | RegExp): Promise<void> {
  await userEvent.click(screen.getByRole("button", { name }));
}

export async function choose(menu: string | RegExp, item: string): Promise<void> {
  await press(menu);
  await userEvent.click(await screen.findByRole("menuitem", { name: item }));
}

export async function pickOption(select: string, option: string): Promise<void> {
  await userEvent.click(screen.getByRole("combobox", { name: select }));
  await userEvent.click(await screen.findByRole("option", { name: option }));
}

export async function retype(label: string, text: string): Promise<void> {
  const box = screen.getByLabelText(label);
  await userEvent.clear(box);
  if (text !== "") await userEvent.type(box, text);
  await userEvent.tab();
}

export const inDialog = (name: string | RegExp) =>
  within(screen.getByRole("dialog", { name, hidden: true }));
