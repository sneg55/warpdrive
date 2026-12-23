// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { CalendarActivity } from "@/features/activities/calendar";
import { HOUR_HEIGHT_PX } from "@/features/activities/weekAgenda";

const { editActivityAction, refresh, push, reportError } = vi.hoisted(() => ({
  editActivityAction: vi.fn(),
  refresh: vi.fn(),
  push: vi.fn(),
  reportError: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push }),
  unstable_isUnrecognizedActionError: () => false,
}));
vi.mock("@/features/activities/actions", () => ({ editActivityAction }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("@/components/shell/ActionErrorProvider", () => ({ useActionError: () => reportError }));
vi.mock("@/features/activities/useInvalidateActivityLists", () => ({
  useInvalidateActivityLists: () => () => Promise.resolve(),
}));
vi.mock("@/features/activities/AddActivityModal", () => ({ AddActivityModal: () => null }));
vi.mock("@/features/activities/ActivityEditModal", () => ({
  ActivityEditModal: () => <div data-testid="edit-modal" />,
}));
vi.mock("@/lib/trpc-client", () => ({
  trpc: { activities: { listTypes: { useQuery: () => ({ data: [] }) } } },
}));

import { WeekAgendaGrid } from "./WeekAgendaGrid";

const DAY_WIDTH_PX = 100;
const dayIsos = [13, 14, 15, 16, 17, 18, 19].map((d) => `2026-07-${d}`);
const WEDNESDAY = "Wednesday 15 July 2026";
const FRIDAY = "Friday 17 July 2026";

function mk(over: Partial<CalendarActivity> = {}): CalendarActivity {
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

function rectOf(this: Element): DOMRect {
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

beforeEach(() => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(rectOf);
  Element.prototype.scrollIntoView = vi.fn();
  editActivityAction.mockResolvedValue({ ok: true, value: { id: "a1" } });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

async function drag(el: Element, dx: number, dy: number): Promise<void> {
  const at = (clientX: number, clientY: number) => ({
    clientX,
    clientY,
    button: 0,
    isPrimary: true,
  });
  await act(async () => {
    fireEvent.pointerDown(el, at(250, 450));
    await Promise.resolve();
  });
  for (const share of [0.5, 1]) {
    await act(async () => {
      fireEvent.pointerMove(document, at(250 + dx * share, 450 + dy * share));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
  await act(async () => {
    fireEvent.pointerUp(document, at(250 + dx, 450 + dy));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function chipIn(day: string): HTMLElement | null {
  return within(screen.getByRole("group", { name: day })).queryByRole("button", { name: "Call" });
}

it("saves a chip dropped on another day and hour, then refreshes", async () => {
  render(<WeekAgendaGrid dayIsos={dayIsos} activities={[mk()]} />);
  await drag(screen.getByRole("button", { name: "Call" }), 2 * DAY_WIDTH_PX, 3 * HOUR_HEIGHT_PX);
  expect(editActivityAction).toHaveBeenCalledWith(
    { id: "a1", dueAt: new Date(2026, 6, 17, 12, 0).toISOString(), allDay: false },
    "csrf",
  );
  await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  expect(reportError).not.toHaveBeenCalled();
});

it("shows the new day while saving, then puts the chip back and reports a refused save", async () => {
  const error = { id: "E_ACTIVITY_004" };
  let settle: (r: unknown) => void = () => {};
  editActivityAction.mockReturnValue(
    new Promise((resolve) => {
      settle = resolve;
    }),
  );
  render(<WeekAgendaGrid dayIsos={dayIsos} activities={[mk()]} />);
  await drag(screen.getByRole("button", { name: "Call" }), 2 * DAY_WIDTH_PX, 0);
  expect(chipIn(FRIDAY)).toBeInTheDocument();
  expect(chipIn(WEDNESDAY)).toBeNull();
  await act(async () => {
    settle({ ok: false, error });
    await Promise.resolve();
  });
  await waitFor(() => expect(chipIn(WEDNESDAY)).toBeInTheDocument());
  expect(chipIn(FRIDAY)).toBeNull();
  expect(reportError).toHaveBeenCalledWith(error);
  expect(refresh).not.toHaveBeenCalled();
});

it("saves only the duration when the bottom edge is dragged", async () => {
  render(<WeekAgendaGrid dayIsos={dayIsos} activities={[mk()]} />);
  const edge = screen.getByRole("button", { name: "Change duration of Call" });
  await drag(edge, 2 * DAY_WIDTH_PX, HOUR_HEIGHT_PX);
  expect(editActivityAction).toHaveBeenCalledWith({ id: "a1", durationMinutes: 120 }, "csrf");
});

it("moves an all-day chip to another day and offers no edge to resize", async () => {
  const allDay = mk({ dueAt: new Date(2026, 6, 15), allDay: true, durationMinutes: null });
  render(<WeekAgendaGrid dayIsos={dayIsos} activities={[allDay]} />);
  expect(screen.queryByRole("button", { name: /Change duration/ })).toBeNull();
  await drag(screen.getByRole("button", { name: "Call" }), -DAY_WIDTH_PX, 0);
  expect(editActivityAction).toHaveBeenCalledWith(
    { id: "a1", dueAt: new Date(2026, 6, 14).toISOString(), allDay: true },
    "csrf",
  );
});

it("saves nothing when the chip lands outside the week", async () => {
  render(<WeekAgendaGrid dayIsos={dayIsos} activities={[mk()]} />);
  await drag(screen.getByRole("button", { name: "Call" }), 20 * DAY_WIDTH_PX, 0);
  expect(editActivityAction).not.toHaveBeenCalled();
});

it("still opens the activity on a click or a press too short to be a drag", async () => {
  render(<WeekAgendaGrid dayIsos={dayIsos} activities={[mk()]} />);
  const chip = screen.getByRole("button", { name: "Call" });
  await drag(chip, 4, 4);
  fireEvent.click(chip);
  expect(editActivityAction).not.toHaveBeenCalled();
  expect(screen.getByTestId("edit-modal")).toBeInTheDocument();
});

it("leaves Enter to open the activity and picks it up with Space", async () => {
  render(<WeekAgendaGrid dayIsos={dayIsos} activities={[mk()]} />);
  const chip = screen.getByRole("button", { name: "Call" });
  expect(fireEvent.keyDown(chip, { code: "Enter" })).toBe(true);
  expect(fireEvent.keyDown(chip, { code: "Space" })).toBe(false);
  expect(await screen.findByText("Picked up Call")).toBeInTheDocument();
});
