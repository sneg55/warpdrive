// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const posthog = vi.hoisted(() => ({ init: vi.fn(), register: vi.fn() }));
vi.mock("posthog-js", () => ({ default: posthog }));
const installConsole = vi.hoisted(() => vi.fn(() => () => {}));
vi.mock("./errorForwarding", () => ({ installGlobalHandlers: () => () => {} }));
vi.mock("./consoleForwarding", () => ({ installConsoleForwarding: installConsole }));

import { TelemetryProvider } from "./TelemetryProvider";

const enabled = {
  key: "k",
  host: "https://h",
  release: "1.0.0",
  commit: "abc",
  disabled: false,
  consoleForwarding: false,
};

afterEach(() => vi.clearAllMocks());

it("inits posthog when enabled", () => {
  render(
    <TelemetryProvider config={enabled}>
      <div>child</div>
    </TelemetryProvider>,
  );
  expect(posthog.init).toHaveBeenCalledWith(
    "k",
    expect.objectContaining({ api_host: "https://h" }),
  );
});

it("enables posthog web-vitals autocapture", () => {
  render(
    <TelemetryProvider config={enabled}>
      <div>child</div>
    </TelemetryProvider>,
  );
  expect(posthog.init).toHaveBeenCalledWith(
    "k",
    expect.objectContaining({ capture_performance: { web_vitals: true } }),
  );
});

it("does not init when disabled", () => {
  render(
    <TelemetryProvider config={{ ...enabled, disabled: true }}>
      <div>child</div>
    </TelemetryProvider>,
  );
  expect(posthog.init).not.toHaveBeenCalled();
});

it.each([
  ["/book/x", 0],
  ["/booking/x", 0],
  ["/deals", 1],
])("on %s calls posthog.init %i times", (path, times) => {
  window.history.pushState(null, "", path);
  render(
    <TelemetryProvider config={{ ...enabled, consoleForwarding: true }}>
      <div>child</div>
    </TelemetryProvider>,
  );
  window.history.pushState(null, "", "/");
  expect(posthog.init).toHaveBeenCalledTimes(times);
  expect(installConsole).toHaveBeenCalledTimes(times);
});

it("drops events once a client-side navigation reaches a public booking page", () => {
  window.history.pushState(null, "", "/deals");
  render(
    <TelemetryProvider config={enabled}>
      <div>child</div>
    </TelemetryProvider>,
  );
  const options = posthog.init.mock.calls[0]?.[1] as {
    before_send: (event: unknown) => unknown;
  };
  const pageview = () => ({ event: "$pageview", properties: { route: "/x" } });
  expect(options.before_send(pageview())).toEqual(pageview());
  window.history.pushState(null, "", "/book/x");
  expect(options.before_send(pageview())).toBeNull();
  window.history.pushState(null, "", "/");
});

it("installs console forwarding only when the flag is on", () => {
  render(
    <TelemetryProvider config={enabled}>
      <div>c</div>
    </TelemetryProvider>,
  );
  expect(installConsole).not.toHaveBeenCalled();
  vi.clearAllMocks();
  render(
    <TelemetryProvider config={{ ...enabled, consoleForwarding: true }}>
      <div>c</div>
    </TelemetryProvider>,
  );
  expect(installConsole).toHaveBeenCalled();
});
