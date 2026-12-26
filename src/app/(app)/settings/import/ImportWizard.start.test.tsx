// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { WizardStart } from "@/features/import/wizardState";

vi.mock("@/features/import/actions", () => ({}));
vi.mock("@/features/import/useImportProgress", () => ({}));
vi.mock("@/lib/trpc-client", () => ({ trpc: { useUtils: () => ({}) } }));

import { ImportWizard } from "./ImportWizard";

afterEach(cleanup);

function renderWizard(start?: WizardStart): void {
  render(
    <ImportWizard
      personDefs={[]}
      orgDefs={[]}
      dealDefs={[]}
      activityDefs={[]}
      leadDefs={[]}
      start={start}
    />,
  );
}

it("opens with the source and record type of the link already chosen", () => {
  renderWizard({ source: "pipedrive", target: "note" });
  expect(screen.getByRole("radio", { name: "Pipedrive export" })).toBeChecked();
  expect(screen.getByRole("radio", { name: "Notes" })).toBeChecked();
});

it("opens on CSV and Organizations without a link", () => {
  renderWizard();
  expect(screen.getByRole("radio", { name: "CSV file" })).toBeChecked();
  expect(screen.getByRole("radio", { name: "Organizations" })).toBeChecked();
});
