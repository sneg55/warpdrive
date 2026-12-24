// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
});

const reportError = vi.hoisted(() => vi.fn());
vi.mock("@/components/shell/ActionErrorProvider", () => ({ useActionError: () => reportError }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "token-1" }));
vi.mock("@/features/release/ui/VersionStamp", () => ({ VersionStamp: () => null }));

import { UserMenu } from "./UserMenu";

const originalLocation = window.location;
const fetchMock = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>();
const assign = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  Object.defineProperty(window, "location", { configurable: true, value: { assign } });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  Object.defineProperty(window, "location", { configurable: true, value: originalLocation });
});

async function clickLogOut(): Promise<void> {
  const user = userEvent.setup();
  render(<UserMenu userId="u1" />);
  await user.click(screen.getByRole("button", { name: "Account menu" }));
  await user.click(screen.getByRole("menuitem", { name: /Log out/ }));
}

describe("UserMenu log out", () => {
  it("posts the CSRF token and then opens the login page", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await clickLogOut();
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/login"));
    expect(fetchMock).toHaveBeenCalledWith(
      "/auth/logout",
      expect.objectContaining({ method: "POST", headers: { "x-csrf-token": "token-1" } }),
    );
  });

  it("reports a refused log out and stays on the page", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 403 }));
    await clickLogOut();
    await waitFor(() => expect(reportError).toHaveBeenCalledWith({ id: "E_AUTH_007" }));
    expect(assign).not.toHaveBeenCalled();
  });

  it("reports a log out that got no answer", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await clickLogOut();
    await waitFor(() => expect(reportError).toHaveBeenCalledTimes(1));
    expect(assign).not.toHaveBeenCalled();
  });
});
