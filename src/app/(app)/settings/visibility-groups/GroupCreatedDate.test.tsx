// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { ViewerTimeZoneProvider } from "@/lib/useViewerZone";
import { GroupCreatedDate } from "./GroupCreatedDate";

afterEach(cleanup);

it("shows the creation day in the viewer's zone", () => {
  render(
    <ViewerTimeZoneProvider value="America/New_York">
      <GroupCreatedDate iso="2026-01-01T02:00:00Z" />
    </ViewerTimeZoneProvider>,
  );
  expect(screen.getByText("Dec 31, 2025")).toBeInTheDocument();
});
