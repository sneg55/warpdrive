// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { MockVoidActionResult } from "@/test/actionResult";

const refresh = vi.hoisted(() => vi.fn());
const setStageAddDealEnabledAction = vi.hoisted(() =>
  vi.fn<(input: { enabled: boolean }, csrf: string) => Promise<MockVoidActionResult>>(),
);
vi.mock("@/components/shell/ActionErrorProvider", () => ({ useActionError: () => vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("@/features/settings/stageAddDealActions", () => ({ setStageAddDealEnabledAction }));

import { StageAddDealSwitch } from "./StageAddDealSwitch";

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("saves the change under its label", async () => {
  setStageAddDealEnabledAction.mockResolvedValue({ ok: true });
  render(<StageAddDealSwitch enabled />);
  const toggle = screen.getByRole("switch", { name: "Add deals from any stage" });
  expect(toggle).toBeChecked();
  fireEvent.click(toggle);
  await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  expect(setStageAddDealEnabledAction).toHaveBeenCalledWith({ enabled: false }, "csrf");
});
