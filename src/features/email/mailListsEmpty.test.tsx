// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/components/shell/ActionErrorProvider", () => ({ useActionError: () => vi.fn() }));
vi.mock("./folderActions", () => ({ deleteDraftAction: vi.fn(), cancelOutboxAction: vi.fn() }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    email: {
      drafts: { list: { useQuery: () => ({ data: [] }) } },
      folders: { outbox: { useQuery: () => ({ data: [] }) } },
    },
    useUtils: () => ({ email: {} }),
  },
}));

import { DraftsList } from "./DraftsList";
import { OutboxList } from "./OutboxList";

afterEach(cleanup);

it.each([
  ["drafts", <DraftsList key="d" onResume={vi.fn()} />, "No saved drafts."],
  ["the outbox", <OutboxList key="o" />, "Nothing queued to send."],
])("shows the shared empty state for %s, with text only", (_name, list, text) => {
  render(list);
  expect(screen.getByRole("status")).toHaveTextContent(text);
  expect(screen.queryByRole("button")).toBeNull();
});
