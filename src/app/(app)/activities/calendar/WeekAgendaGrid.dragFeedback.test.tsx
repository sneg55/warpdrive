// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

import {
  DAY_WIDTH_PX,
  dayIsos,
  drag,
  FRIDAY,
  hold,
  mk,
  press,
  rectOf,
  WEDNESDAY,
} from "./calendarDragTestHelpers";
import { WeekAgendaGrid } from "./WeekAgendaGrid";

beforeEach(() => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(rectOf);
  Element.prototype.scrollIntoView = vi.fn();
  editActivityAction.mockResolvedValue({ ok: true, value: { id: "a1" } });
});
afterEach(async () => {
  fireEvent.keyDown(document.body, { code: "Escape" });
  cleanup();
  await new Promise((resolve) => setTimeout(resolve, CLICK_SUPPRESSION_MS));
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

function chipIn(day: string): HTMLElement | null {
  return within(screen.getByRole("group", { name: day })).queryByRole("button", { name: "Call" });
}

const CLICK_SUPPRESSION_MS = 60;
const SAVED = { ok: true, value: { id: "a1" } };
const REFUSED = { ok: false, error: { id: "E_PERM_001" } };

function callChip(): HTMLElement {
  return screen.getByRole("button", { name: "Call" });
}

function callEdge(): HTMLElement {
  return screen.getByRole("button", { name: "Change duration of Call" });
}

function holdSavesOpen(): Array<(result: unknown) => Promise<void>> {
  const saves: Array<(result: unknown) => Promise<void>> = [];
  editActivityAction.mockImplementation(
    () =>
      new Promise((resolve) => {
        saves.push((result) =>
          act(async () => {
            resolve(result);
            await new Promise((done) => setTimeout(done, 0));
          }),
        );
      }),
  );
  return saves;
}

describe("the drop time while dragging", () => {
  it("shows the target day and time beside a moving chip, and still announces it", async () => {
    render(<WeekAgendaGrid dayIsos={dayIsos} activities={[mk()]} />);
    await hold(callChip(), 2 * DAY_WIDTH_PX, 3 * HOUR_HEIGHT_PX);
    expect(screen.getByText("Fri 17, 12:00 to 13:00").closest(".sr-only")).toBeNull();
    expect(screen.getByText(`${FRIDAY}, 12:00 to 13:00`)).toHaveClass("sr-only");
    await press(document.body, "Escape");
    expect(screen.queryByText(/^Fri 17,/)).toBeNull();
  });

  it("shows the new end on the chip whose edge is dragged", async () => {
    render(<WeekAgendaGrid dayIsos={dayIsos} activities={[mk()]} />);
    await hold(callEdge(), 0, HOUR_HEIGHT_PX);
    const label = screen.getByText("Wed 15, 09:00 to 11:00");
    expect(callEdge().parentElement).toContainElement(label);
    expect(callEdge().parentElement).toHaveClass("overflow-visible");
    expect(callEdge().parentElement).not.toHaveClass("overflow-hidden");
  });

  it("shows only the day for an all-day chip", async () => {
    const allDay = mk({ dueAt: new Date(2026, 6, 15), allDay: true, durationMinutes: null });
    render(<WeekAgendaGrid dayIsos={dayIsos} activities={[allDay]} />);
    expect(screen.getAllByText("Tue 14")).toHaveLength(1);
    await hold(callChip(), -DAY_WIDTH_PX, 0);
    expect(screen.getAllByText("Tue 14")).toHaveLength(2);
  });
});

describe("the resize edge", () => {
  it("opens the activity on a plain click", () => {
    render(<WeekAgendaGrid dayIsos={dayIsos} activities={[mk({ durationMinutes: null })]} />);
    fireEvent.click(callEdge());
    expect(screen.getByTestId("edit-modal")).toBeInTheDocument();
  });

  it("does not open the activity on the click a browser fires after a drag", async () => {
    render(<WeekAgendaGrid dayIsos={dayIsos} activities={[mk()]} />);
    await hold(callEdge(), 0, HOUR_HEIGHT_PX);
    await act(async () => {
      fireEvent.pointerUp(document);
      fireEvent.click(callEdge());
      await Promise.resolve();
    });
    expect(editActivityAction).toHaveBeenCalledOnce();
    expect(screen.queryByTestId("edit-modal")).toBeNull();
  });

  it("still resizes from the keyboard without opening the activity", async () => {
    render(<WeekAgendaGrid dayIsos={dayIsos} activities={[mk()]} />);
    await press(callEdge(), "Space");
    await press(callEdge(), "ArrowDown");
    await press(callEdge(), "ArrowDown");
    await press(callEdge(), "Space");
    expect(editActivityAction).toHaveBeenCalledWith({ id: "a1", durationMinutes: 120 }, "csrf");
    expect(screen.queryByTestId("edit-modal")).toBeNull();
  });
});

describe("a chip whose save is pending", () => {
  it("cannot be moved or resized until the save settles, then can again", async () => {
    const saves = holdSavesOpen();
    render(<WeekAgendaGrid dayIsos={dayIsos} activities={[mk()]} />);
    await drag(callChip(), 2 * DAY_WIDTH_PX, 0);
    await drag(callChip(), -DAY_WIDTH_PX, HOUR_HEIGHT_PX);
    await drag(callEdge(), 0, HOUR_HEIGHT_PX);
    await press(callEdge(), "Space");
    await press(callEdge(), "ArrowDown");
    await press(callEdge(), "Space");
    expect(editActivityAction).toHaveBeenCalledOnce();
    await saves[0]?.(REFUSED);
    expect(chipIn(WEDNESDAY)).toBeInTheDocument();
    await drag(callEdge(), 0, HOUR_HEIGHT_PX);
    expect(editActivityAction).toHaveBeenLastCalledWith({ id: "a1", durationMinutes: 120 }, "csrf");
    await saves[1]?.(SAVED);
  });

  it("still opens on a click", async () => {
    const saves = holdSavesOpen();
    render(<WeekAgendaGrid dayIsos={dayIsos} activities={[mk()]} />);
    await drag(callChip(), 2 * DAY_WIDTH_PX, 0);
    await act(() => new Promise((resolve) => setTimeout(resolve, CLICK_SUPPRESSION_MS)));
    expect(callChip()).not.toHaveAttribute("aria-disabled", "true");
    fireEvent.click(callChip());
    expect(screen.getByTestId("edit-modal")).toBeInTheDocument();
    await saves[0]?.(SAVED);
  });

  it("leaves other chips draggable, and stays locked while a refused move is still drawn", async () => {
    const saves = holdSavesOpen();
    const lunch = mk({ id: "b1", subject: "Lunch", dueAt: new Date(2026, 6, 15, 12) });
    render(<WeekAgendaGrid dayIsos={dayIsos} activities={[mk(), lunch]} />);
    await drag(callChip(), 2 * DAY_WIDTH_PX, 0);
    await drag(screen.getByRole("button", { name: "Lunch" }), DAY_WIDTH_PX, 0);
    expect(editActivityAction).toHaveBeenCalledTimes(2);
    await saves[0]?.(REFUSED);
    expect(chipIn(FRIDAY)).toBeInTheDocument();
    await drag(callEdge(), 0, HOUR_HEIGHT_PX);
    expect(editActivityAction).toHaveBeenCalledTimes(2);
    await saves[1]?.(SAVED);
    expect(chipIn(WEDNESDAY)).toBeInTheDocument();
  });
});
