// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RestartOverlay } from "./RestartOverlay";
import { RestartMonitor } from "./restartMonitor";

function monitorReading(
  reading: "up" | "restarting",
  probe = vi.fn(() => Promise.resolve(reading)),
): RestartMonitor {
  return new RestartMonitor({
    probe,
    reload: vi.fn(),
    schedule: () => undefined,
    jitter: () => 0,
  });
}

afterEach(cleanup);

describe("RestartOverlay", () => {
  it("renders nothing while the app is reachable", () => {
    render(<RestartOverlay monitor={monitorReading("up")} />);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("covers the app with the restart notice once a restart is confirmed", async () => {
    const monitor = monitorReading("restarting");
    render(<RestartOverlay monitor={monitor} />);
    await act(async () => {
      monitor.reportSuspect();
      await Promise.resolve();
    });
    const dialog = screen.getByRole("alertdialog", { name: "Back in a moment" });
    expect(dialog.textContent).toContain("your saved work is safe");
  });

  it("starts checking when any same-origin request, such as a server action, hits the proxy outage page", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response(null, { status: 503 }))),
    );
    const probe = vi.fn(() => Promise.resolve("up" as const));
    render(<RestartOverlay monitor={monitorReading("up", probe)} />);
    await act(async () => {
      await fetch("/deals/1", { method: "POST" });
    });
    expect(probe).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it.each([
    "/book/x",
    "/booking/x",
  ])("never covers or reloads %s, so an invitee's typing is kept", async (path) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response(null, { status: 503 }))),
    );
    window.history.pushState(null, "", path);
    const probe = vi.fn(() => Promise.resolve("restarting" as const));
    render(<RestartOverlay monitor={monitorReading("restarting", probe)} />);
    await act(async () => {
      await fetch("/api/booking/x", { method: "POST" });
    });
    window.history.pushState(null, "", "/");
    vi.unstubAllGlobals();
    expect(probe).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});
