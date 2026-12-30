// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/contacts/people" }));

const listPeopleQuery = vi.fn();
const listOrgsQuery = vi.fn();
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    useUtils: () => ({
      client: {
        contacts: {
          listPeople: { query: listPeopleQuery },
          listOrgs: { query: listOrgsQuery },
        },
      },
      savedFilters: { listByTarget: { invalidate: vi.fn() } },
    }),
    identity: { assignableUsers: { useQuery: () => ({ data: [] }) } },
    labels: {
      listByTarget: { useQuery: () => ({ data: [] }) },
      appliedNames: { useQuery: () => ({ data: [] }) },
    },
    savedFilters: { listByTarget: { useQuery: () => ({ data: [] }) } },
  },
}));
vi.mock("./actions", () => ({
  deletePersonAction: vi.fn(),
  deleteOrgAction: vi.fn(),
  mergePersonsAction: vi.fn(),
  mergeOrgsAction: vi.fn(),
}));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("@/features/identity/preferencesActions", () => ({ setColumnViewAction: vi.fn() }));
vi.mock("./QuickAddContact", () => ({
  QuickAddContact: ({ kind }: { kind: string }) => <button type="button">add {kind}</button>,
}));

import { OrgsList } from "./OrgsList";
import { PeopleList } from "./PeopleList";

afterEach(() => {
  cleanup();
  listPeopleQuery.mockReset();
  listOrgsQuery.mockReset();
});

const NOTHING = { total: 0, rows: [], refLabels: { user: {}, person: {}, org: {} } };

function applyFilter(): void {
  fireEvent.click(screen.getByRole("button", { name: "Filter" }));
  fireEvent.click(screen.getByRole("button", { name: /add condition/i }));
  fireEvent.change(screen.getByLabelText("Condition 1 value"), { target: { value: "zzz" } });
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
}

const LISTS = [
  {
    name: "PeopleList",
    element: <PeopleList baseCurrency="USD" rows={[]} total={0} />,
    query: listPeopleQuery,
    empty: "No people yet",
    filtered: "No people match this filter",
    add: "add person",
  },
  {
    name: "OrgsList",
    element: <OrgsList baseCurrency="USD" rows={[]} total={0} />,
    query: listOrgsQuery,
    empty: "No organizations yet",
    filtered: "No organizations match this filter",
    add: "add org",
  },
];

describe.each(LISTS)("$name with no rows", ({ element, query, empty, filtered, add }) => {
  it("offers the page's add action when nothing exists yet", () => {
    render(element);
    const state = screen.getByRole("status");
    expect(state).toHaveTextContent(empty);
    expect(within(state).getByRole("button", { name: add })).toBeInTheDocument();
  });

  it("offers to clear the filter when a filter hides everything", async () => {
    query.mockResolvedValue(NOTHING);
    const rows = [{ id: "r1", name: "Jane Roe" }];
    render({ ...element, props: { ...element.props, rows: withDefaults(rows), total: 1 } });

    applyFilter();
    await screen.findByText(filtered);
    fireEvent.click(screen.getByRole("button", { name: "Clear filter" }));

    await vi.waitFor(() =>
      expect(query).toHaveBeenLastCalledWith(expect.objectContaining({ filter: undefined })),
    );
  });
});

function withDefaults(rows: { id: string; name: string }[]) {
  return rows.map((row) => ({
    ...row,
    primaryEmail: null,
    phone: null,
    orgId: null,
    orgName: null,
    address: null,
    peopleCount: 0,
    closedDeals: 0,
    openDeals: 0,
    customFields: {},
  }));
}
