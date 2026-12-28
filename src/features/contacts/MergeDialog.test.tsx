// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import type { ActionResult } from "@/types/actionResult";

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
});

vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    contacts: {
      orgOptions: {
        useQuery: () => ({
          data: [
            { id: "o1", name: "Acme" },
            { id: "o2", name: "Globex" },
          ],
        }),
      },
      personOptions: {
        useQuery: () => ({
          data: [
            { id: "p1", name: "Jane Roe" },
            { id: "p2", name: "John Doe" },
          ],
        }),
      },
    },
  },
}));

const { mergeOrgsAction, mergePersonsAction } = vi.hoisted(() => ({
  mergeOrgsAction: vi.fn(
    (): Promise<ActionResult<{ id: string }>> => Promise.resolve({ ok: true, value: { id: "o1" } }),
  ),
  mergePersonsAction: vi.fn(() => Promise.resolve({ ok: true as const, value: { id: "p1" } })),
}));
vi.mock("./actions", () => ({ mergeOrgsAction, mergePersonsAction }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "tok" }));

import { MergeDialog } from "./MergeDialog";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function pick(labelText: string, optionText: string): void {
  fireEvent.click(screen.getByLabelText(labelText));
  fireEvent.click(screen.getByRole("option", { name: optionText }));
}

describe("MergeDialog", () => {
  it("disables confirm until both a partner and a survivor are chosen", () => {
    render(<MergeDialog kind="org" current={{ id: "o1", name: "Acme" }} onMerged={() => {}} />);
    const confirm = screen.getByRole("button", { name: "Merge" });
    expect(confirm).toBeDisabled();
    pick("Merge with", "Globex");
    pick("Survivor", "Acme");
    expect(confirm).toBeEnabled();
  });

  it("says before confirming what the survivor takes over", () => {
    render(<MergeDialog kind="org" current={{ id: "o1", name: "Acme" }} onMerged={() => {}} />);
    expect(screen.getByText(/fill only what is empty on the survivor/)).toBeInTheDocument();
  });

  it("calls mergeOrgsAction with the chosen survivor and merged-away ids", async () => {
    const onMerged = vi.fn();
    render(<MergeDialog kind="org" current={{ id: "o1", name: "Acme" }} onMerged={onMerged} />);
    pick("Merge with", "Globex");
    pick("Survivor", "Acme");
    fireEvent.click(screen.getByRole("button", { name: "Merge" }));
    await vi.waitFor(() =>
      expect(mergeOrgsAction).toHaveBeenCalledWith(
        expect.objectContaining({ survivorId: "o1", mergedId: "o2" }),
        "tok",
      ),
    );
    await vi.waitFor(() => expect(onMerged).toHaveBeenCalledWith("o1"));
  });

  it("calls mergePersonsAction for kind=person and reports the survivor id", async () => {
    const onMerged = vi.fn();
    render(
      <MergeDialog kind="person" current={{ id: "p1", name: "Jane Roe" }} onMerged={onMerged} />,
    );
    pick("Merge with", "John Doe");
    pick("Survivor", "John Doe");
    fireEvent.click(screen.getByRole("button", { name: "Merge" }));
    await vi.waitFor(() =>
      expect(mergePersonsAction).toHaveBeenCalledWith(
        expect.objectContaining({ survivorId: "p2", mergedId: "p1" }),
        "tok",
      ),
    );
    await vi.waitFor(() => expect(onMerged).toHaveBeenCalledWith("p2"));
  });

  it("says to remove labels when the two records have too many", async () => {
    mergeOrgsAction.mockResolvedValueOnce({
      ok: false,
      error: { id: ERROR_IDS.CONTACT_MERGE_LABEL_LIMIT },
    });
    render(<MergeDialog kind="org" current={{ id: "o1", name: "Acme" }} onMerged={() => {}} />);
    pick("Merge with", "Globex");
    pick("Survivor", "Acme");
    fireEvent.click(screen.getByRole("button", { name: "Merge" }));
    expect(await screen.findByText(/more than 24 labels between them/)).toBeInTheDocument();
  });

  it("does not mention emails or phones for organizations", () => {
    render(<MergeDialog kind="org" current={{ id: "o1", name: "Acme" }} onMerged={() => {}} />);
    expect(screen.queryByText(/Emails, phones/)).toBeNull();
  });

  it("sits on a card surface with token-coloured labels", () => {
    render(<MergeDialog kind="org" current={{ id: "o1", name: "Acme" }} onMerged={() => {}} />);
    const label = screen.getByText("Merge with");
    expect(label).toHaveClass("text-muted-foreground");
    const panel = label.closest("div.rounded-md");
    expect(panel).toHaveClass("bg-card");
    expect(panel?.className).not.toMatch(/-gray-/);
  });
});
