// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LeftNav } from "./LeftNav";

const route = vi.hoisted(() => ({ path: "/pipeline" }));
vi.mock("next/navigation", () => ({ usePathname: () => route.path }));

afterEach(() => {
  cleanup();
  document.cookie = "wd_nav_expanded=; path=/; max-age=0";
  route.path = "/pipeline";
});

const link = () => screen.queryByRole("link", { name: "Finish setup, 1 of 4 done" });

it.each(["0", "1"])("shows the setup link with its count, expanded or not (%s)", (expanded) => {
  document.cookie = `wd_nav_expanded=${expanded}; path=/`;
  render(<LeftNav setupProgress={{ done: 1, total: 4 }} />);
  expect(link()?.getAttribute("href")).toBe("/setup");
  expect(link()?.textContent).toContain("1/4");
});

it("marks the link as current on the setup page", () => {
  route.path = "/setup";
  render(<LeftNav setupProgress={{ done: 1, total: 4 }} />);
  expect(link()?.getAttribute("aria-current")).toBe("page");
});

it("has no setup link once there is no open setup", () => {
  render(<LeftNav setupProgress={null} />);
  expect(screen.queryByRole("link", { name: /Finish setup/ })).toBeNull();
});
