// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

beforeEach(() => useVersionMock.mockReset());
afterEach(cleanup);

describe("VersionStamp", () => {
  it("renders nothing while the query has no data", () => {
    useVersionMock.mockReturnValue({ data: undefined });
    const { container } = render(<VersionStamp />);
    expect(container.firstChild).toBeNull();
  });

  it("links a released version to its GitHub release page", () => {
    mockStatus({});
    render(<VersionStamp />);
    const link = screen.getByRole("link", { name: "Warpdrive v2.24.0" });
    expect(link).toHaveAttribute(
      "href",
      "https://github.com/sneg55/warpdrive/releases/tag/v2.24.0",
    );
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("appends the short commit SHA when a commit is set", () => {
    mockStatus({ commit: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678" });
    render(<VersionStamp />);
    expect(screen.getByRole("link", { name: "Warpdrive v2.24.0 · a1b2c3d" })).toBeInTheDocument();
  });

  it("shows a dev build without a release link", () => {
    mockStatus({ current: "dev", currentReleaseUrl: null });
    render(<VersionStamp />);
    expect(screen.getByText("Warpdrive dev")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("shows the short commit on a dev build without a release link", () => {
    mockStatus({ current: "dev", commit: "a1b2c3d4e5", currentReleaseUrl: null });
    render(<VersionStamp />);
    expect(screen.getByText("Warpdrive dev · a1b2c3d")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
