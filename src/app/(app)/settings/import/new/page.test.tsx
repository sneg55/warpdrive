// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ImportWizardProps } from "../ImportWizard";

const granted = vi.hoisted(() => ({ actions: new Set<string>() }));
const setup = vi.hoisted(() => ({ open: false }));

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
vi.mock("@/features/setup/setupState", () => ({
  openSetupFor: vi.fn(() => Promise.resolve(setup.open ? {} : null)),
}));
vi.mock("../ImportWizard", () => ({
  ImportWizard: (props: ImportWizardProps) => (
    <>
      <p>{props.canCreateFields === true ? "may create fields" : "may not create fields"}</p>
      <p>{`opens on ${props.start?.source} ${props.start?.target}`}</p>
      <p>{props.backToSetup === true ? "links back to setup" : "no link to setup"}</p>
    </>
  ),
}));

afterEach(cleanup);

it("lets the wizard create fields for a user who manages data fields", async () => {
  granted.actions = new Set(["data.import", "metadata.manage"]);
  const { default: NewImportPage } = await import("./page");
  render(await NewImportPage({ searchParams: Promise.resolve({}) }));
  expect(screen.getByText("may create fields")).toBeTruthy();
});

it("keeps field creation out of the wizard for a user who only imports", async () => {
  granted.actions = new Set(["data.import"]);
  const { default: NewImportPage } = await import("./page");
  render(await NewImportPage({ searchParams: Promise.resolve({}) }));
  expect(screen.getByText("may not create fields")).toBeTruthy();
});

it("opens the wizard on the source and record type in the address", async () => {
  granted.actions = new Set(["data.import"]);
  const { default: NewImportPage } = await import("./page");
  const searchParams = Promise.resolve({ source: "pipedrive", target: "lead" });
  render(await NewImportPage({ searchParams }));
  expect(screen.getByText("opens on pipedrive lead")).toBeTruthy();
  expect(screen.getByText("no link to setup")).toBeTruthy();
});

it("lets the last step link back to setup while setup is open", async () => {
  granted.actions = new Set(["data.import"]);
  setup.open = true;
  const { default: NewImportPage } = await import("./page");
  render(await NewImportPage({ searchParams: Promise.resolve({ source: "x" }) }));
  expect(screen.getByText("opens on csv organization")).toBeTruthy();
  expect(screen.getByText("links back to setup")).toBeTruthy();
});
