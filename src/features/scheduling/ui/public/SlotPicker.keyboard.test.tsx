// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderPage, slotsAnswer, stubApi } from "./publicPageTestKit";
import { SlotPicker } from "./SlotPicker";
import { useSlotPicker } from "./useSlotPicker";

vi.mock("@/lib/browserTimeZone", () => ({ browserTimeZone: () => "UTC" }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const at = (day: string) => `2030-${day}T10:00:00.000Z`;
const TIMES: Record<string, string[]> = {
  "2030-01": [at("01-08"), at("01-10"), at("01-15")],
  "2030-02": [],
  "2030-03": [at("03-05"), at("03-20")],
};

function Harness() {
  const window = { start: at("01-07"), end: at("03-31") };
  const picker = useSlotPicker({ basePath: "/api/booking/x", window, active: true });
  return <SlotPicker picker={picker} notice={null} onPick={vi.fn()} />;
}

async function open() {
  stubApi({
    slots: (request) => slotsAnswer(TIMES[request.query.from?.slice(0, 7) ?? ""] ?? [])(request),
  });
  renderPage(<Harness />);
  await screen.findByRole("button", { name: /January 8th/ });
}

const focusOn = (name: RegExp) =>
  act(() => {
    screen.getByRole("button", { name }).focus();
  });
const calendar = () => screen.getByRole("group", { name: "Days with free times" });

describe("SlotPicker by keyboard", () => {
  it("moves between free days inside a month", async () => {
    await open();
    focusOn(/January 8th/);
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("button", { name: /January 10th/ })).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}{ArrowLeft}{ArrowDown}");
    expect(screen.getByRole("button", { name: /January 15th/ })).toHaveFocus();
  });

  it("moves past the last free day into the next month, and past an empty month", async () => {
    await open();
    focusOn(/January 15th/);
    await userEvent.keyboard("{ArrowRight}");
    expect(await screen.findByText("February 2030")).toBeVisible();
    await screen.findByText("No free times in this month.");
    expect(calendar()).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    await waitFor(() => expect(screen.getByRole("button", { name: /March 5th/ })).toHaveFocus());
  });

  it("moves back before the first free day onto the last one of an earlier month", async () => {
    await open();
    focusOn(/January 15th/);
    await userEvent.keyboard("{ArrowRight}");
    await screen.findByText("No free times in this month.");
    await userEvent.keyboard("{ArrowLeft}");
    await waitFor(() => expect(screen.getByRole("button", { name: /January 15th/ })).toHaveFocus());
  });

  it("stays put at the ends of the window", async () => {
    await open();
    focusOn(/January 8th/);
    await userEvent.keyboard("{ArrowLeft}");
    expect(screen.getByText("January 2030")).toBeVisible();
    expect(screen.getByRole("button", { name: /January 8th/ })).toHaveFocus();
  });
});
