// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ViewerTimeZoneProvider } from "@/lib/useViewerZone";
import { press, resetServer, retype, stubBrowserApis } from "./schedulerTestKit";

vi.mock("../actions", () => ({ createLinkAction: vi.fn(), updateLinkAction: vi.fn() }));
vi.mock("next/navigation", () => ({ unstable_isUnrecognizedActionError: () => false }));
vi.mock("@/lib/trpc-client", async () => (await import("./schedulerTestKit")).trpcMock);

import { LinkEditorDialog } from "./LinkEditorDialog";

const onClose = vi.fn();
const QUESTION = "Discard your changes?";

beforeEach(() => {
  resetServer();
  stubBrowserApis();
  render(
    <ViewerTimeZoneProvider value="Asia/Tokyo">
      <LinkEditorDialog
        mode={{ type: "create", kind: "general" }}
        onClose={onClose}
        onSaved={vi.fn()}
      />
    </ViewerTimeZoneProvider>,
  );
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("closes at once when nothing changed", async () => {
  await press("Cancel");
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("asks before dropping changes, also with Escape", async () => {
  await retype("Meeting name", "Intro call");
  await userEvent.keyboard("{Escape}");
  expect(onClose).not.toHaveBeenCalled();
  await press("Keep editing");
  expect(screen.getByLabelText("Meeting name")).toHaveValue("Intro call");

  await press("Cancel");
  await press("Discard");
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("asks when a time is typed but not yet left", async () => {
  await userEvent.type(screen.getByLabelText("Monday from"), "8");
  await userEvent.keyboard("{Escape}");
  expect(screen.getByText(QUESTION)).toBeInTheDocument();
});

it("does not ask after a search in the zone list", async () => {
  await press("Time zone");
  await userEvent.type(screen.getByPlaceholderText("Search..."), "berl");
  await userEvent.keyboard("{Escape}");
  expect(onClose).not.toHaveBeenCalled();
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByText(QUESTION)).not.toBeInTheDocument();
  expect(onClose).toHaveBeenCalledTimes(1);
});

it.each([
  ["Meeting name", "a{Backspace}"],
  ["Monday from", "{Backspace}0"],
])("does not ask when %s is back to what it was", async (label, keys) => {
  await userEvent.type(screen.getByLabelText(label), keys);
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByText(QUESTION)).not.toBeInTheDocument();
  expect(onClose).toHaveBeenCalledTimes(1);
});
