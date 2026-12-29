import { type ComponentType, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

const SECTIONS = [
  ["DealSidebarSection", "@/extensions/client/dealSidebar"],
  ["PersonSidebarSection", "@/extensions/client/personSidebar"],
  ["ConnectionsSection", "@/extensions/server/connections"],
  ["DashboardHeaderSection", "@/extensions/server/dashboard"],
] as const;

it.each(SECTIONS)("core tests render an empty %s, whatever is installed", async (name, id) => {
  const stubbed = (await import(id)) as Record<string, ComponentType>;
  const Section = stubbed[name];
  if (Section === undefined) throw new Error(`${name} has no stub`);
  expect(vi.isMockFunction(Section)).toBe(true);
  expect(renderToStaticMarkup(createElement(Section))).toBe("");
});
