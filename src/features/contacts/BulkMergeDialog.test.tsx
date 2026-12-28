// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";

const mergePersonsAction = vi.fn();
const mergeOrgsAction = vi.fn();
vi.mock("./actions", () => ({
  mergePersonsAction: (...a: unknown[]) => mergePersonsAction(...a),
  mergeOrgsAction: (...a: unknown[]) => mergeOrgsAction(...a),
}));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));

import { BulkMergeDialog } from "./BulkMergeDialog";

afterEach(() => {
  cleanup();
  mergePersonsAction.mockReset();
  mergeOrgsAction.mockReset();
});

const RECORDS: [{ id: string; name: string }, { id: string; name: string }] = [
  { id: "p1", name: "Jane Roe" },
  { id: "p2", name: "Jane R." },
];

describe("BulkMergeDialog", () => {
  it("merges the two records, keeping the chosen survivor and merging the other away", async () => {
    mergePersonsAction.mockResolvedValue({ ok: true, value: { id: "p1" } });
    const onMerged = vi.fn();
    render(
      <BulkMergeDialog kind="person" records={RECORDS} onMerged={onMerged} onClose={vi.fn()} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Merge" }));

    await waitFor(() =>
      expect(mergePersonsAction).toHaveBeenCalledWith(
        { survivorId: "p1", mergedId: "p2", fieldChoices: {} },
        "csrf",
      ),
    );
    await waitFor(() => expect(onMerged).toHaveBeenCalledWith("p1"));
  });

  it("says before confirming what the survivor takes over", () => {
    render(
      <BulkMergeDialog kind="person" records={RECORDS} onMerged={vi.fn()} onClose={vi.fn()} />,
    );
    expect(screen.getByText(/fill only what is empty on the survivor/)).toBeInTheDocument();
  });

  it("surfaces a merge failure without calling onMerged", async () => {
    mergePersonsAction.mockResolvedValue({ ok: false, error: { id: "E_PERM_001" } });
    const onMerged = vi.fn();
    render(
      <BulkMergeDialog kind="person" records={RECORDS} onMerged={onMerged} onClose={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Merge" }));

    await screen.findByText(/could not merge/i);
    expect(onMerged).not.toHaveBeenCalled();
  });

  it("says to remove labels when the two records have too many", async () => {
    mergePersonsAction.mockResolvedValue({
      ok: false,
      error: { id: ERROR_IDS.CONTACT_MERGE_LABEL_LIMIT },
    });
    render(
      <BulkMergeDialog kind="person" records={RECORDS} onMerged={vi.fn()} onClose={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Merge" }));

    await screen.findByText(/more than 24 labels between them. Remove some/);
  });

  it("mentions emails and phones for people only", () => {
    const { rerender } = render(
      <BulkMergeDialog kind="person" records={RECORDS} onMerged={vi.fn()} onClose={vi.fn()} />,
    );
    expect(screen.getByText(/Emails, phones and labels are combined/)).toBeInTheDocument();
    rerender(<BulkMergeDialog kind="org" records={RECORDS} onMerged={vi.fn()} onClose={vi.fn()} />);
    expect(screen.queryByText(/Emails, phones/)).toBeNull();
    expect(screen.getByText(/Labels are combined/)).toBeInTheDocument();
  });
});
