// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/trpc-client", () => ({
  trpc: { search: { query: { useQuery: vi.fn() } } },
}));

import { SearchResultsList } from "./CommandPalette";

afterEach(cleanup);

const TWIN = { primary: "Acme partnership", secondary: "25000", match: null };

describe("SearchResultsList deal status", () => {
  it("tells apart a won and an open deal with the same title", () => {
    render(
      <SearchResultsList
        results={{
          deals: [
            { ...TWIN, id: "d1", status: "won" },
            { ...TWIN, id: "d2", status: "open" },
          ],
          people: [],
          organizations: [],
          leads: [],
        }}
        onSelect={() => {}}
      />,
    );
    const [first, second] = screen.getAllByRole("option");
    expect(first).toHaveTextContent(/^Acme partnershipWon25000$/);
    expect(second).toHaveTextContent(/^Acme partnershipOpen25000$/);
  });

  it("shows no status badge on person rows", () => {
    render(
      <SearchResultsList
        results={{
          deals: [],
          people: [{ id: "p1", primary: "Maya", secondary: null, match: null }],
          organizations: [],
          leads: [],
        }}
        onSelect={() => {}}
      />,
    );
    const row = screen.getByRole("option");
    expect(within(row).queryByLabelText(/Deal status/)).toBeNull();
  });
});
