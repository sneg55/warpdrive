// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { DealStatus } from "@/constants/dealStatus";
import type { SearchResults } from "@/types/search";

const { fetchSearch } = vi.hoisted(() => ({ fetchSearch: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    search: {
      query: {
        useQuery: (input: { q: string }, options: object) =>
          useQuery({ queryKey: ["search", input], queryFn: () => fetchSearch(input), ...options }),
      },
    },
  },
}));

import { makeQueryClient } from "@/lib/queryClient";
import { CommandPalette } from "./CommandPalette";
import { OPEN_SEARCH_EVENT } from "./events";

afterEach(() => {
  cleanup();
  fetchSearch.mockReset();
});

function dealWith(status: DealStatus): SearchResults {
  return {
    deals: [{ id: "d1", primary: "Acme renewal", secondary: null, match: null, status }],
    people: [],
    organizations: [],
    leads: [],
  };
}

function search(text: string): void {
  act(() => {
    fireEvent(window, new Event(OPEN_SEARCH_EVENT));
  });
  fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), { target: { value: text } });
}

it("shows no result of a repeated search until its current deal status has loaded", async () => {
  render(
    <QueryClientProvider client={makeQueryClient()}>
      <CommandPalette />
    </QueryClientProvider>,
  );
  fetchSearch.mockResolvedValueOnce(dealWith("open"));
  search("acme");
  fireEvent.click(await screen.findByText("Acme renewal"));

  let finishRepeat: (results: SearchResults) => void = () => {};
  fetchSearch.mockReturnValueOnce(
    new Promise<SearchResults>((resolve) => {
      finishRepeat = resolve;
    }),
  );
  search("acme");
  await vi.waitFor(() => expect(fetchSearch).toHaveBeenCalledTimes(2));
  expect(screen.queryByText("Acme renewal")).not.toBeInTheDocument();

  finishRepeat(dealWith("won"));
  expect(await screen.findByText("Won")).toBeInTheDocument();
});

it("ignores a result that another search box cached for the same text", async () => {
  const client = makeQueryClient();
  client.setQueryDefaults(["search"], { gcTime: 60_000 });
  client.setQueryData(["search", { q: "acme" }], dealWith("open"));
  render(
    <QueryClientProvider client={client}>
      <CommandPalette />
    </QueryClientProvider>,
  );
  fetchSearch.mockReturnValueOnce(new Promise<SearchResults>(() => {}));
  search("acme");
  await vi.waitFor(() => expect(fetchSearch).toHaveBeenCalledTimes(1));
  expect(screen.queryByText("Acme renewal")).not.toBeInTheDocument();
});
