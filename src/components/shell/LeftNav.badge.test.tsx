// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { Box } from "lucide-react";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { NavBadges } from "@/types/extensionUi";
import { LeftNav } from "./LeftNav";

vi.mock("next/navigation", () => ({ usePathname: () => "/gadgets/list" }));
vi.mock("@/extensions/client/navItems", () => ({
  extensionNavItems: [
    {
      key: "gadgets",
      href: "/gadgets/list",
      section: "/gadgets",
      label: "Gadgets",
      icon: Box,
    },
  ],
}));

vi.stubGlobal("matchMedia", (query: string) => ({
  matches: /min-width/.test(query),
  media: query,
  addEventListener: () => {},
  removeEventListener: () => {},
  addListener: () => {},
  removeListener: () => {},
  dispatchEvent: () => false,
}));

afterEach(() => {
  cleanup();
  document.cookie = "wd_nav_expanded=; path=/; max-age=0";
});

function inboxLink(): HTMLElement {
  return screen.getByRole("link", { name: /Email/ });
}

describe("LeftNav inbox badge placement", () => {
  test("expanded nav puts the badge at the right end of the row, after the label", () => {
    document.cookie = "wd_nav_expanded=1; path=/";
    render(<LeftNav initialExpanded badges={{ inbox: <span data-testid="badge">362</span> }} />);
    const badge = screen.getByTestId("badge");
    const icon = inboxLink().querySelector("svg");
    expect(icon?.parentElement?.contains(badge)).toBe(false);
    expect(inboxLink().lastElementChild?.contains(badge)).toBe(true);
    expect(badge.parentElement?.className).toMatch(/\bml-auto\b/);
  });

  test("collapsed nav keeps the badge pinned to the icon corner", () => {
    document.cookie = "wd_nav_expanded=0; path=/";
    render(
      <LeftNav initialExpanded={false} badges={{ inbox: <span data-testid="badge">3</span> }} />,
    );
    const badge = screen.getByTestId("badge");
    const icon = inboxLink().querySelector("svg");
    expect(icon?.parentElement?.contains(badge)).toBe(true);
  });
});

describe("LeftNav extension items", () => {
  test("links an extension item with its icon and marks it current anywhere in its section", () => {
    document.cookie = "wd_nav_expanded=1; path=/";
    render(<LeftNav initialExpanded />);
    const link = screen.getByRole("link", { name: "Gadgets" });
    expect(link.getAttribute("href")).toBe("/gadgets/list");
    expect(link.getAttribute("aria-current")).toBe("page");
    expect(link.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(inboxLink().getAttribute("aria-current")).toBeNull();
  });

  test("puts a badge on the row of its own key", () => {
    document.cookie = "wd_nav_expanded=1; path=/";
    const badges = { gadgets: <span data-testid="pending">9</span> } as NavBadges;
    render(<LeftNav initialExpanded badges={badges} />);
    const badge = screen.getByTestId("pending");
    expect(screen.getByRole("link", { name: /Gadgets/ }).contains(badge)).toBe(true);
    expect(inboxLink().contains(badge)).toBe(false);
  });

  test("places extension items between Performance and Settings", () => {
    render(<LeftNav initialExpanded />);
    const names = screen.getAllByRole("link").map((l) => l.textContent);
    expect(names.indexOf("Gadgets")).toBe(names.indexOf("Performance") + 1);
    expect(names.indexOf("Settings")).toBe(names.indexOf("Gadgets") + 1);
  });
});
