// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { ViewerTimeZoneProvider } from "@/lib/useViewerZone";
import { ConnectionsClient } from "./ConnectionsClient";

const connection = {
  clientId: "c1",
  clientName: "Test client",
  connectedAtIso: "2026-07-01T10:00:00.000Z",
  lastUsedAtIso: null,
};

afterEach(cleanup);

it("renders the connection timestamps in the viewer's zone, identically on server and client", () => {
  const tree = (
    <ViewerTimeZoneProvider value="Europe/Rome">
      <ConnectionsClient connections={[connection]} />
    </ViewerTimeZoneProvider>
  );
  const serverMarkup = renderToStaticMarkup(tree);
  render(tree);
  const expected = "7/1/2026, 12:00:00 PM";
  expect(serverMarkup).toContain(expected);
  expect(screen.getByText(new RegExp(expected.replace(/[/:]/g, ".")))).toBeInTheDocument();
});

it("does not render a guessed timestamp when the viewer uses the browser default", () => {
  const serverMarkup = renderToStaticMarkup(<ConnectionsClient connections={[connection]} />);
  expect(serverMarkup).not.toContain("7/1/2026");
});
