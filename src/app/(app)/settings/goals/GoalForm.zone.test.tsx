// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SETTINGS_STRINGS } from "@/constants/settingsStrings";
import { GoalForm } from "./GoalForm";

vi.mock("@/lib/browserTimeZone", () => ({ browserTimeZone: () => "America/New_York" }));

let root: Root | null = null;
let container: HTMLElement | null = null;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-07-16T02:00:00.000Z"));
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  cleanup();
  vi.useRealTimers();
});

it("starts a new goal on the browser's day after hydrating from the server render", async () => {
  const onSubmit = vi.fn(() => Promise.resolve({ ok: true }));
  const form = (
    <GoalForm
      users={[]}
      teams={[]}
      pipelines={[]}
      activityTypes={[]}
      submitLabel="Add goal"
      onSubmit={onSubmit}
      onDone={() => {}}
    />
  );
  container = document.body.appendChild(document.createElement("div"));
  container.innerHTML = renderToString(form);
  const host = container;
  await act(() => {
    root = hydrateRoot(host, form);
    return Promise.resolve();
  });

  const view = within(host);
  fireEvent.change(view.getByLabelText(SETTINGS_STRINGS.goalTarget), { target: { value: "5" } });
  await act(() => {
    fireEvent.click(screen.getByRole("button", { name: "Add goal" }));
    return Promise.resolve();
  });

  expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ startsOn: "2026-07-15" }));
});
