// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LATE,
  NINE,
  networkDown,
  OPEN_WINDOW,
  refusal,
  renderPage,
  slotsAnswer,
  stubApi,
  TEN,
} from "./publicPageTestKit";
import { SlotPicker } from "./SlotPicker";
import { useSlotPicker } from "./useSlotPicker";

vi.mock("@/lib/browserTimeZone", () => ({ browserTimeZone: () => "Europe/Berlin" }));

let language = "en-GB";
beforeEach(() => {
  language = "en-GB";
  vi.spyOn(navigator, "language", "get").mockImplementation(() => language);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const onPick = vi.fn();

function Harness({ window }: { window: { start: string; end: string } }) {
  const picker = useSlotPicker({ basePath: "/api/booking/x", window, active: true });
  return <SlotPicker picker={picker} notice={null} onPick={onPick} />;
}

function open(slots: Parameters<typeof stubApi>[0]["slots"], window = OPEN_WINDOW) {
  const api = stubApi({ slots });
  renderPage(<Harness window={window} />);
  return api;
}

const day = (name: RegExp) => screen.findByRole("button", { name });

async function changeZone(search: string, option: string): Promise<void> {
  await userEvent.click(screen.getByRole("button", { name: /^Time zone/ }));
  await userEvent.type(screen.getByPlaceholderText("Search..."), search);
  await userEvent.click(await screen.findByRole("option", { name: option }));
}

describe("SlotPicker", () => {
  it("groups times by day in the browser's zone and regroups them when the zone changes", async () => {
    open(slotsAnswer([NINE, LATE]));
    await userEvent.click(await day(/January 10th/));
    expect(await screen.findByRole("button", { name: "00:30" })).toBeVisible();
    expect(await day(/January 9th/)).toBeDisabled();

    await changeZone("new york", "America/New York");
    await waitFor(async () => expect(await day(/January 9th/)).toBeEnabled());
    expect(await day(/January 10th/)).toBeDisabled();
    await userEvent.click(await day(/January 9th/));
    expect(await screen.findByRole("button", { name: "18:30" })).toBeVisible();
  });

  it("names the zone in use and offers UTC", async () => {
    open(slotsAnswer([NINE]));
    expect(
      await screen.findByRole("button", { name: "Time zone, Europe/Berlin" }),
    ).toHaveTextContent("Europe/Berlin");
    await changeZone("utc", "UTC");
    expect(screen.getByRole("button", { name: "Time zone, UTC" })).toBeVisible();
  });

  it("follows the visitor's 12 hour style", async () => {
    language = "en-US";
    open(slotsAnswer([NINE]));
    await userEvent.click(await day(/January 8th/));
    expect(await screen.findByRole("button", { name: /^9:00\sAM$/ })).toBeVisible();
  });

  it("hands back the instant that was picked", async () => {
    open(slotsAnswer([NINE, TEN]));
    await userEvent.click(await day(/January 8th/));
    const times = await screen.findByRole("list", { name: "Tue 8 January" });
    expect(within(times).getAllByRole("button")).toHaveLength(2);
    await userEvent.click(within(times).getByRole("button", { name: "10:00" }));
    expect(onPick).toHaveBeenCalledWith(TEN);
  });

  it("opens on the first bookable month and stops at the ends of the window", async () => {
    const api = open(slotsAnswer([]), {
      start: "2030-03-05T09:00:00.000Z",
      end: "2030-04-30T22:00:00.000Z",
    });
    expect(await screen.findByText("March 2030")).toBeVisible();
    const previous = screen.getByRole("button", { name: /previous month/i });
    const next = screen.getByRole("button", { name: /next month/i });
    expect(previous).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(next);
    expect(await screen.findByText("April 2030")).toBeVisible();
    expect(next).toHaveAttribute("aria-disabled", "true");
    await waitFor(() => expect(api.reads()).toHaveLength(2));
    expect(api.reads()[1]?.query).toEqual({
      from: "2030-03-31T22:00:00.000Z",
      to: "2030-04-30T22:00:00.000Z",
    });
  });

  it("says when a month has no times, but not while it is still loading", async () => {
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    open(async () => {
      await held;
      return Response.json({ ok: true, slots: [] });
    });
    await screen.findByRole("grid");
    expect(screen.queryByText("No free times in this month.")).toBeNull();
    release();
    expect(await screen.findByText("No free times in this month.")).toBeVisible();
  });

  it.each([
    ["the network fails", networkDown, "Something went wrong. Try again."],
    [
      "there are too many requests",
      refusal("E_SCHED_018", 429),
      "Too many requests. Wait a minute and try again.",
    ],
  ])("asks once when %s, then again on Try again", async (_name, answer, copy) => {
    const api = open(answer);
    expect(await screen.findByText(copy)).toBeVisible();
    expect(api.reads()).toHaveLength(1);
    api.answers.slots = slotsAnswer([NINE]);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(async () => expect(await day(/January 8th/)).toBeEnabled());
    expect(screen.queryByText(copy)).toBeNull();
  });
});
