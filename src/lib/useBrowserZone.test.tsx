// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { useBrowserZone } from "./useBrowserZone";
import { ViewerTimeZoneProvider } from "./useViewerZone";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

function Probe(): React.ReactNode {
  const zone = useBrowserZone();
  return <span data-testid="zone">{zone ?? "none"}</span>;
}

it("has no zone during server rendering, even when a profile zone is stored", () => {
  const markup = renderToStaticMarkup(
    <ViewerTimeZoneProvider value="Europe/Rome">
      <Probe />
    </ViewerTimeZoneProvider>,
  );
  expect(markup).toBe('<span data-testid="zone">none</span>');
});

it("resolves the browser zone once mounted, ignoring the stored profile zone", () => {
  vi.stubEnv("TZ", "Asia/Tokyo");
  render(
    <ViewerTimeZoneProvider value="UTC">
      <Probe />
    </ViewerTimeZoneProvider>,
  );
  expect(screen.getByTestId("zone")).toHaveTextContent("Asia/Tokyo");
});
