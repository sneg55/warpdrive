// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const granted = vi.hoisted(() => ({ actions: new Set<string>() }));

vi.mock("@/db/client", () => ({ db: {} }));
vi.mock("@/features/permissions/can", () => ({
  can: vi.fn((_actor: unknown, action: string) => granted.actions.has(action)),
}));
vi.mock("@/server/trpc/context", () => ({
  createContext: vi.fn(() => Promise.resolve({ actor: { id: "actor-1" } })),
}));
vi.mock("@/features/custom-fields/defsRepo", () => ({
  listDefs: vi.fn(() => Promise.resolve([])),
}));
vi.mock("@/features/custom-fields/hiddenBuiltinsRepo", () => ({
  listHiddenBuiltins: vi.fn(() =>
    Promise.resolve({
      person: new Set(),
      organization: new Set(),
      deal: new Set(),
      activity: new Set(),
      lead: new Set(),
    }),
  ),
}));
vi.mock("../ImportWizard", () => ({
  ImportWizard: (props: { canCreateFields?: boolean }) => (
    <p>{props.canCreateFields === true ? "may create fields" : "may not create fields"}</p>
  ),
}));

afterEach(cleanup);

it("lets the wizard create fields for a user who manages data fields", async () => {
  granted.actions = new Set(["data.import", "metadata.manage"]);
  const { default: NewImportPage } = await import("./page");
  render(await NewImportPage());
  expect(screen.getByText("may create fields")).toBeTruthy();
});

it("keeps field creation out of the wizard for a user who only imports", async () => {
  granted.actions = new Set(["data.import"]);
  const { default: NewImportPage } = await import("./page");
  render(await NewImportPage());
  expect(screen.getByText("may not create fields")).toBeTruthy();
});
