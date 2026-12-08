// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { VersionStatus } from "../types";

const { useVersionMock } = vi.hoisted(() => ({ useVersionMock: vi.fn() }));
vi.mock("./useVersion", () => ({ useVersion: useVersionMock }));

import { VersionStamp } from "./VersionStamp";

const base: VersionStatus = {
  current: "2.24.0",
  latest: null,
  releaseUrl: null,
  releaseNotes: null,
  updateAvailable: null,
  checkedAt: null,
  disabled: false,
  commit: null,
  currentReleaseUrl: "https://github.com/sneg55/warpdrive/releases/tag/v2.24.0",
};

function mockStatus(status: Partial<VersionStatus>): void {
  useVersionMock.mockReturnValue({ data: { ...base, ...status } });
}

function renderInMenu(): void {
  render(
    <DropdownMenu open>
      <DropdownMenuTrigger>Account menu</DropdownMenuTrigger>
      <DropdownMenuContent aria-label="Account">
        <VersionStamp />
      </DropdownMenuContent>
    </DropdownMenu>,
  );
}

beforeEach(() => useVersionMock.mockReset());
afterEach(cleanup);

describe("VersionStamp", () => {
  it("renders nothing, not even its separator, while the query has no data", () => {
    useVersionMock.mockReturnValue({ data: undefined });
    renderInMenu();
    expect(screen.queryByRole("separator")).toBeNull();
    expect(screen.queryByText(/Warpdrive/)).toBeNull();
  });

  it("links a released version to its GitHub release page as a keyboard-reachable menu item", () => {
    mockStatus({});
    renderInMenu();
    const item = screen.getByRole("menuitem", { name: "Warpdrive v2.24.0" });
    expect(item).toHaveAttribute(
      "href",
      "https://github.com/sneg55/warpdrive/releases/tag/v2.24.0",
    );
    expect(item).toHaveAttribute("target", "_blank");
    expect(screen.getByRole("separator")).toBeInTheDocument();
  });

  it("appends the short commit SHA when a commit is set", () => {
    mockStatus({ commit: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678" });
    renderInMenu();
    expect(
      screen.getByRole("menuitem", { name: "Warpdrive v2.24.0 · a1b2c3d" }),
    ).toBeInTheDocument();
  });

  it("shows a dev build without a release link", () => {
    mockStatus({ current: "dev", currentReleaseUrl: null });
    renderInMenu();
    expect(screen.getByText("Warpdrive dev")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("menuitem")).toBeNull();
  });

  it("shows the short commit on a dev build without a release link", () => {
    mockStatus({ current: "dev", commit: "a1b2c3d4e5", currentReleaseUrl: null });
    renderInMenu();
    expect(screen.getByText("Warpdrive dev · a1b2c3d")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
