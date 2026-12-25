// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ActionResult } from "@/types/actionResult";
import { press, resetServer, server } from "./schedulerTestKit";

const { resendUnsentAction, toastSuccess } = vi.hoisted(() => ({
  resendUnsentAction:
    vi.fn<(csrf: string) => Promise<ActionResult<{ queued: number; failed: number }>>>(),
  toastSuccess: vi.fn(),
}));
vi.mock("../actions", () => ({ resendUnsentAction }));
vi.mock("sonner", () => ({ toast: { success: toastSuccess } }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("next/navigation", () => ({ unstable_isUnrecognizedActionError: () => false }));
vi.mock("@/lib/trpc-client", async () => (await import("./schedulerTestKit")).trpcMock);

import { UnsentBanner } from "./UnsentBanner";

beforeEach(() => {
  resetServer();
  resendUnsentAction.mockResolvedValue({ ok: true, value: { queued: 2, failed: 0 } });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const onSent = vi.fn();

it("counts one or several updates", () => {
  const { rerender } = render(<UnsentBanner count={1} onSent={onSent} />);
  expect(screen.getByText("1 calendar update didn't reach Google.")).toBeInTheDocument();
  rerender(<UnsentBanner count={3} onSent={onSent} />);
  expect(screen.getByText("3 calendar updates didn't reach Google.")).toBeInTheDocument();
});

it("sends them again and refreshes the count", async () => {
  render(<UnsentBanner count={3} onSent={onSent} />);
  await press("Send again");
  await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
  expect(onSent).toHaveBeenCalled();
  expect(resendUnsentAction).toHaveBeenCalledWith("csrf");
  expect(server.invalidate.unsent).toHaveBeenCalled();
});

it("says so when only some could be queued", async () => {
  resendUnsentAction.mockResolvedValue({ ok: true, value: { queued: 4, failed: 1 } });
  render(<UnsentBanner count={3} onSent={onSent} />);
  await press("Send again");
  expect(await screen.findByRole("alert")).toHaveTextContent("Some updates could not be sent");
  expect(toastSuccess).not.toHaveBeenCalled();
  expect(onSent).not.toHaveBeenCalled();
});

it("shows why it failed and can be tried again", async () => {
  resendUnsentAction.mockResolvedValue({ ok: false, error: { id: "E_SCHED_010" } });
  render(<UnsentBanner count={3} onSent={onSent} />);
  await press("Send again");
  expect(await screen.findByRole("alert")).toHaveTextContent("Connect Google Calendar first.");
  expect(screen.getByRole("button", { name: "Send again" })).toBeEnabled();
});
