// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
});

type Res = { ok: true; value: { threadId: string } } | { ok: false; error: { id: string } };
const setFollowUpStatusMock = vi.fn<() => Promise<Res>>(() =>
  Promise.resolve({ ok: true, value: { threadId: "t1" } }),
);
const setThreadLabelMock = vi.fn<() => Promise<Res>>(() =>
  Promise.resolve({ ok: true, value: { threadId: "t1" } }),
);
vi.mock("./threadAttributesActions", () => ({
  setFollowUpStatusAction: (...a: unknown[]) => setFollowUpStatusMock(...(a as [])),
  setThreadLabelAction: (...a: unknown[]) => setThreadLabelMock(...(a as [])),
}));
vi.mock("./mailLabelsActions", () => ({ createMailLabelAction: vi.fn() }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));

const catalog = [
  { id: "l1", key: "important", name: "Important", color: "red", order: 0 },
  { id: "l2", key: "to_do", name: "To do", color: "orange", order: 1 },
];
const invalidate = vi.fn();
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    mailLabels: { list: { useQuery: () => ({ data: catalog }) } },
    useUtils: () => ({ mailLabels: { list: { invalidate } } }),
  },
}));

import { ThreadFollowUpControls } from "./ThreadFollowUpControls";

afterEach(() => {
  cleanup();
  setFollowUpStatusMock.mockClear();
  setThreadLabelMock.mockClear();
});

const onChanged = vi.fn();

it("picking a follow-up status calls setFollowUpStatusAction with the picked value", () => {
  render(
    <ThreadFollowUpControls
      threadId="t1"
      followUpStatus={null}
      labels={[]}
      onChanged={onChanged}
    />,
  );
  fireEvent.click(screen.getByLabelText("Follow-up"));
  fireEvent.click(screen.getByText("Waiting"));
  expect(setFollowUpStatusMock).toHaveBeenCalledWith("csrf", { threadId: "t1", status: "waiting" });
});

it("picking an inactive catalog label adds it via setThreadLabelAction", async () => {
  render(
    <ThreadFollowUpControls
      threadId="t1"
      followUpStatus={null}
      labels={[]}
      onChanged={onChanged}
    />,
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: /add label/i }));
  await user.click(screen.getByText("Important"));
  expect(setThreadLabelMock).toHaveBeenCalledWith("csrf", {
    threadId: "t1",
    key: "important",
    applied: true,
  });
});

it("picking an active catalog label removes it via setThreadLabelAction", async () => {
  render(
    <ThreadFollowUpControls
      threadId="t1"
      followUpStatus={null}
      labels={["important"]}
      onChanged={onChanged}
    />,
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: /add label/i }));
  await user.click(screen.getByRole("option", { name: /Important/ }));
  expect(setThreadLabelMock).toHaveBeenCalledWith("csrf", {
    threadId: "t1",
    key: "important",
    applied: false,
  });
});

it("refreshes the labels and the thread when the picked label was just deleted", async () => {
  setThreadLabelMock.mockResolvedValueOnce({ ok: false, error: { id: "E_GMAIL_025" } });
  const changed = vi.fn();
  render(
    <ThreadFollowUpControls threadId="t1" followUpStatus={null} labels={[]} onChanged={changed} />,
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: /add label/i }));
  await user.click(screen.getByText("Important"));
  expect(await screen.findByText(/someone deleted that label/i)).toBeInTheDocument();
  expect(invalidate).toHaveBeenCalled();
  expect(changed).toHaveBeenCalled();
});
