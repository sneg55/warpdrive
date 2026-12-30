// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type React from "react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("./AddLeadButton", () => ({ AddLeadButton: () => null }));
vi.mock("./LeadFilters", () => ({ LeadFilters: () => null }));
vi.mock("@/components/data-table/ColumnsMenu", () => ({ ColumnsMenu: () => null }));

import { LeadsActionBar, type LeadsActionBarProps } from "./LeadsActionBar";

afterEach(cleanup);

it("boxes an export failure with the destructive Alert", () => {
  const props = {
    filter: "inbox",
    count: 0,
    canExport: false,
    canImport: false,
    catalog: [],
    order: [],
    visibleKeys: new Set<string>(),
    exporting: false,
    exportError: "Export failed",
  } as unknown as LeadsActionBarProps;
  const Bar = LeadsActionBar as (p: LeadsActionBarProps) => React.ReactElement;
  render(<Bar {...props} />);
  expect(screen.getByRole("alert")).toHaveClass("border-destructive/50", "mb-3");
  expect(screen.getByRole("alert")).toHaveTextContent("Export failed");
});
