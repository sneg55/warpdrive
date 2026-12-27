import type { ReactElement } from "react";
import { expect, it, vi } from "vitest";

vi.mock("@/server/trpc/context", () => ({
  createContext: () =>
    Promise.resolve({
      actor: { id: "a1", type: "admin", isActive: true, groupIds: new Set(), flags: new Set() },
    }),
}));
vi.mock("@/server/trpc/root", () => ({
  createCaller: () => ({
    pipeline: { list: () => Promise.resolve([{ id: "p1", name: "Sales", stages: [] }]) },
    deal: { board: () => Promise.resolve({ cards: [] }) },
  }),
}));
vi.mock("@/db/client", () => ({ db: {} }));
vi.mock("@/features/observability/serverTiming", () => ({
  timed: (_name: string, run: () => unknown) => run(),
  timingRoute: () => Promise.resolve(),
}));
vi.mock("@/features/identity/preferencesForActor", () => ({
  getPreferencesForActor: () => Promise.resolve({ ui: {}, density: "comfortable" }),
}));
vi.mock("@/features/deals/initialBoardView", () => ({
  resolveInitialBoardView: () => Promise.resolve(undefined),
}));
vi.mock("@/features/deals/boardView", () => ({ boardViewDefinition: () => undefined }));
vi.mock("@/features/deals/lostReasonPolicy", () => ({
  readLostReasonPolicy: () => Promise.resolve(undefined),
}));
vi.mock("@/features/settings/readBaseCurrency", () => ({
  readBaseCurrency: () => Promise.resolve("USD"),
}));
vi.mock("@/features/settings/readStageAddDeal", () => ({
  isStageAddDealOn: () => Promise.resolve(false),
}));
vi.mock("@/features/navigation/resolvePipeline", () => ({
  resolveVisiblePipeline: (rows: unknown[]) => rows[0],
}));
vi.mock("@/features/deals/Board", () => ({ Board: () => null }));

import PipelineBoardPage from "./page";

it("hands the board the company's stage add setting on the first render", async () => {
  const main = (await PipelineBoardPage({
    params: Promise.resolve({ id: "p1" }),
  })) as ReactElement<{ children: ReactElement<{ stageAddDealEnabled?: boolean }> }>;
  expect(main.props.children.props.stageAddDealEnabled).toBe(false);
});
