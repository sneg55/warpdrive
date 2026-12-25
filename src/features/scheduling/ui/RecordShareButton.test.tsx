// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("../actions", async () => (await import("./shareTestKit")).actions);
vi.mock("@/lib/trpc-client", async () => (await import("./schedulerTestKit")).trpcMock);

import { RecordShareButton } from "./RecordShareButton";
import { SchedulerOnProvider } from "./SchedulerOnProvider";
import { DEAL_ID } from "./shareTestKit";

afterEach(cleanup);

it("offers the scheduler on a record unless the company has turned it off", () => {
  const button = <RecordShareButton dealId={DEAL_ID} personId={null} />;
  const { container, rerender } = render(<SchedulerOnProvider on>{button}</SchedulerOnProvider>);
  expect(screen.getByRole("button", { name: "Meeting scheduler" })).toBeVisible();
  rerender(<SchedulerOnProvider on={false}>{button}</SchedulerOnProvider>);
  expect(container).toBeEmptyDOMElement();
});
