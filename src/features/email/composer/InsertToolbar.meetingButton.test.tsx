// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TOOLBAR_BUTTON_CLASS } from "./composer.constants";

vi.mock("@/features/scheduling/actions", () => ({}));
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    email: {
      templates: {
        list: { useQuery: () => ({ data: [] }) },
        get: { useQuery: () => ({ data: undefined }) },
      },
      mergeContext: { useQuery: () => ({ data: {}, isPending: false }) },
    },
  },
}));
vi.mock("./SaveAsTemplateDialog", () => ({ SaveAsTemplateDialog: () => null }));

import { SchedulerOnProvider } from "@/features/scheduling/ui/SchedulerOnProvider";
import { InsertToolbar } from "./InsertToolbar";

afterEach(cleanup);

describe("InsertToolbar, the meeting scheduler button", () => {
  it("has the height, text size and weight of Insert field", () => {
    render(
      <InsertToolbar onSubjectChange={vi.fn()} onBodyChange={vi.fn()} onInsertLink={vi.fn()} />,
    );

    for (const name of ["Meeting scheduler", "Insert field"]) {
      const classes = screen.getByRole("button", { name }).className;
      expect(classes).toContain(TOOLBAR_BUTTON_CLASS);
      expect(classes).not.toMatch(/\bh-8\b|text-sm|font-semibold/);
    }
  });

  it("is left out when the company has turned the scheduler off", () => {
    render(
      <SchedulerOnProvider on={false}>
        <InsertToolbar onSubjectChange={vi.fn()} onBodyChange={vi.fn()} onInsertLink={vi.fn()} />
      </SchedulerOnProvider>,
    );

    expect(screen.queryByRole("button", { name: "Meeting scheduler" })).toBeNull();
    expect(screen.getByRole("button", { name: "Insert field" })).toBeVisible();
  });
});
