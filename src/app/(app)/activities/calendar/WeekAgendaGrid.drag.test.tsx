// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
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
  mk,
  rectOf,
  WEDNESDAY,
} from "./calendarDragTestHelpers";
import { WeekAgendaGrid } from "./WeekAgendaGrid";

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

it.each([
  ["first", WEDNESDAY, DAY_WIDTH_PX],
  ["last", "Thursday 16 July 2026", 2 * DAY_WIDTH_PX],
])("moves an overnight activity by its real start from its %s day", async (_, day, dx) => {
  const overnight = mk({ dueAt: new Date(2026, 6, 15, 22), durationMinutes: 240 });
  render(<WeekAgendaGrid dayIsos={dayIsos} activities={[overnight]} />);
  const chip = chipIn(day);
  if (chip === null) throw new Error("no chip on that day");
  await drag(chip, dx, -3 * HOUR_HEIGHT_PX);
  expect(editActivityAction).toHaveBeenCalledWith(
    { id: "a1", dueAt: new Date(2026, 6, 16, 19).toISOString(), allDay: false },
    "csrf",
  );
});
