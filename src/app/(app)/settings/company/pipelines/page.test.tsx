// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ createContext: vi.fn(), isStageAddDealOn: vi.fn() }));
vi.mock("@/server/trpc/context", () => ({ createContext: mocks.createContext }));
vi.mock("@/server/trpc/root", () => ({
  createCaller: () => ({ pipeline: { list: () => Promise.resolve([]) } }),
}));
vi.mock("@/db/client", () => ({ db: {} }));
vi.mock("@/features/settings/readStageAddDeal", () => ({
  isStageAddDealOn: mocks.isStageAddDealOn,
}));
vi.mock("@/features/pipelines/CreatePipelineButton", () => ({ CreatePipelineButton: () => null }));
vi.mock("./StageAddDealSwitch", () => ({
  StageAddDealSwitch: ({ enabled }: { enabled: boolean }) => (
    <div data-testid="stage-add-switch">{String(enabled)}</div>
  ),
}));

import PipelinesSettingsPage from "./page";

afterEach(cleanup);

async function renderAs(type: "admin" | "regular", flags: string[]): Promise<void> {
  mocks.createContext.mockResolvedValue({
    actor: { id: "actor-1", type, isActive: true, groupIds: new Set(), flags: new Set(flags) },
  });
  mocks.isStageAddDealOn.mockResolvedValue(false);
  render(await PipelinesSettingsPage());
}

it("shows an admin the switch with the stored setting", async () => {
  await renderAs("admin", []);
  expect(screen.getByTestId("stage-add-switch")).toHaveTextContent("false");
});

it("hides the switch from someone who only manages pipelines", async () => {
  await renderAs("regular", ["pipeline.manage"]);
  expect(screen.getByText("No pipelines yet.")).toBeInTheDocument();
  expect(screen.queryByTestId("stage-add-switch")).toBeNull();
});
