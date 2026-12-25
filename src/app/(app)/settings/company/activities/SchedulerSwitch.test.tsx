// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { MockVoidActionResult } from "@/test/actionResult";

const report = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());
const setSchedulerEnabledAction = vi.hoisted(() =>
  vi.fn<(input: { enabled: boolean }, csrf: string) => Promise<MockVoidActionResult>>(),
);
vi.mock("@/components/shell/ActionErrorProvider", () => ({ useActionError: () => report }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("@/features/settings/schedulerActions", () => ({ setSchedulerEnabledAction }));

import { SchedulerSwitch } from "./SchedulerSwitch";

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const toggle = () => screen.getByRole("switch", { name: "Meeting scheduler" });

it("saves the change and refreshes the navigation", async () => {
  setSchedulerEnabledAction.mockResolvedValue({ ok: true });
  render(<SchedulerSwitch enabled />);
  expect(toggle()).toBeChecked();
  fireEvent.click(toggle());
  await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  expect(setSchedulerEnabledAction).toHaveBeenCalledWith({ enabled: false }, "csrf");
  expect(toggle()).not.toBeChecked();
});

it("reports a refusal and goes back to the stored setting", async () => {
  setSchedulerEnabledAction.mockResolvedValue({ ok: false, error: { id: "E_PERM_001" } });
  render(<SchedulerSwitch enabled />);
  fireEvent.click(toggle());
  await waitFor(() => expect(report).toHaveBeenCalledWith({ id: "E_PERM_001" }));
  expect(toggle()).toBeChecked();
});
