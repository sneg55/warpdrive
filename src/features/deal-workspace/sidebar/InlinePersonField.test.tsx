// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type PeopleQuery = {
  data?: Array<{ id: string; name: string }>;
  isError: boolean;
};

const { updateDealAction, createPersonAction, invalidate, refresh } = vi.hoisted(() => ({
  updateDealAction: vi.fn(() => Promise.resolve({ ok: true, deal: { id: "d1", updatedAt: "x" } })),
  createPersonAction: vi.fn(() => Promise.resolve({ ok: true, value: { id: "pnew" } })),
  invalidate: vi.fn(() => Promise.resolve()),
  refresh: vi.fn(),
}));
const people = vi.hoisted((): { current: PeopleQuery; enabled: (on: boolean) => void } => ({
  current: { isError: false },
  enabled: vi.fn(),
}));
vi.mock("@/features/deals/updateAction", () => ({ updateDealAction }));
vi.mock("@/features/contacts/actions", () => ({ createPersonAction }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
const { reportError, invalidateChangeLog, refetchPeople } = vi.hoisted(() => ({
  reportError: vi.fn(),
  invalidateChangeLog: vi.fn(() => Promise.resolve()),
  refetchPeople: vi.fn(),
}));
vi.mock("@/features/deal-workspace/DealActionErrorProvider", () => ({
  useDealActionError: () => reportError,
}));
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    useUtils: () => ({
      deal: { participants: { invalidate } },
      collaboration: { listChangeLog: { invalidate: invalidateChangeLog } },
      intercom: { list: { invalidate } },
      brevo: { list: { invalidate } },
      xDms: { dealConversations: { invalidate } },
      contacts: {
        dealsForPerson: { invalidate },
        personOptions: { invalidate },
        listPeopleForOrg: { invalidate },
      },
    }),
    contacts: {
      personOptions: {
        useQuery: (_input: undefined, opts: { enabled: boolean }) => {
          people.enabled(opts.enabled);
          return { ...people.current, refetch: refetchPeople };
        },
      },
      listPeopleForOrg: {
        useQuery: () => ({
          data: [
            { id: "p1", name: "Milan K" },
            { id: "p2", name: "Ann Inside" },
          ],
        }),
      },
    },
  },
}));

import { InlinePersonField } from "./InlinePersonField";

beforeEach(() => {
  people.current = { data: PEOPLE, isError: false };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const PEOPLE = [
  { id: "p1", name: "Milan K" },
  { id: "p2", name: "Ann Inside" },
  { id: "p3", name: "Olga Outside" },
];

function renderField(over: Partial<React.ComponentProps<typeof InlinePersonField>> = {}) {
  render(
    <InlinePersonField
      dealId="d1"
      expectedUpdatedAt="2026-07-02T00:00:00.000Z"
      person={{ id: "p1", name: "Milan K" }}
      orgId="o1"
      {...over}
    />,
  );
}

function edit(): HTMLElement {
  fireEvent.click(screen.getByRole("button", { name: "Edit Person" }));
  return screen.getByLabelText("Person");
}

const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));

describe("InlinePersonField", () => {
  it("opens on the people in the deal's organization, keeping the current person filled in", () => {
    renderField();
    expect(screen.getByRole("link", { name: "Milan K" })).toHaveAttribute(
      "href",
      "/contacts/people/p1",
    );
    const box = edit() as HTMLInputElement;
    expect(box).toHaveValue("Milan K");
    expect(box.value.slice(box.selectionStart ?? 0, box.selectionEnd ?? 0)).toBe("Milan K");
    expect(screen.getByRole("button", { name: "Ann Inside" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Olga Outside" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /as new person/ })).not.toBeInTheDocument();
  });

  it("loads people only once editing starts, then focuses the box", () => {
    people.current = { data: undefined, isError: false };
    const field = (
      <InlinePersonField
        dealId="d1"
        expectedUpdatedAt="2026-07-02T00:00:00.000Z"
        person={{ id: "p1", name: "Milan K" }}
        orgId="o1"
      />
    );
    const { rerender } = render(field);
    expect(people.enabled).toHaveBeenLastCalledWith(false);
    fireEvent.click(screen.getByRole("button", { name: "Edit Person" }));
    expect(people.enabled).toHaveBeenLastCalledWith(true);
    expect(screen.getByText("Loading people...")).toBeInTheDocument();
    people.current = { data: PEOPLE, isError: false };
    rerender(<InlinePersonField {...field.props} />);
    expect(screen.getByLabelText("Person")).toHaveFocus();
  });

  it("says so when the people list cannot be loaded", () => {
    people.current = { data: undefined, isError: true };
    renderField();
    fireEvent.click(screen.getByRole("button", { name: "Edit Person" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load people.");
  });

  it("switches to a chosen person and refreshes what depends on it", async () => {
    renderField();
    edit();
    fireEvent.mouseDown(screen.getByRole("button", { name: "Ann Inside" }));
    save();
    await waitFor(() =>
      expect(updateDealAction).toHaveBeenCalledWith(
        { dealId: "d1", expectedUpdatedAt: "2026-07-02T00:00:00.000Z", personId: "p2" },
        "csrf",
      ),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(createPersonAction).not.toHaveBeenCalled();
  });

  it("finds people outside the organization when searching", () => {
    renderField();
    fireEvent.change(edit(), { target: { value: "olga" } });
    expect(screen.getByRole("button", { name: "Olga Outside" })).toBeInTheDocument();
  });

  it("creates a new person in the deal's organization and links them", async () => {
    renderField();
    fireEvent.change(edit(), { target: { value: "Zed New" } });
    fireEvent.mouseDown(screen.getByRole("button", { name: "+ Add 'Zed New' as new person" }));
    save();
    await waitFor(() =>
      expect(createPersonAction).toHaveBeenCalledWith(
        { name: "Zed New", orgId: "o1", emails: [], phones: [], customFields: {} },
        "csrf",
      ),
    );
    await waitFor(() =>
      expect(updateDealAction).toHaveBeenCalledWith(
        expect.objectContaining({ personId: "pnew" }),
        "csrf",
      ),
    );
  });

  it("says why when the workspace requires more fields for a new person", async () => {
    createPersonAction.mockResolvedValueOnce({
      ok: false,
      error: { id: "E_CF_003" },
    } as never);
    renderField();
    fireEvent.change(edit(), { target: { value: "Zed New" } });
    save();
    expect(await screen.findByRole("alert")).toHaveTextContent(/requires more person fields/);
    expect(updateDealAction).not.toHaveBeenCalled();
  });

  it("offers to add a person when the deal has none, and does not overwrite a hidden one", () => {
    renderField({ person: null });
    expect(screen.getByRole("button", { name: "Add person" })).toBeInTheDocument();
    cleanup();
    renderField({ person: null, personHidden: true });
    expect(screen.getByText("Hidden person")).toBeInTheDocument();
    fireEvent.blur(edit());
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("hands a concurrent-edit conflict to the deal error dialog, which reloads the deal", async () => {
    const conflict = { id: "E_DEAL_002" };
    updateDealAction.mockResolvedValueOnce({ ok: false, error: conflict } as never);
    renderField();
    edit();
    fireEvent.mouseDown(screen.getByRole("button", { name: "Ann Inside" }));
    save();
    await waitFor(() => expect(reportError).toHaveBeenCalledWith(conflict));
  });

  it("says the person was created when only linking failed, and retries without a duplicate", async () => {
    updateDealAction.mockResolvedValueOnce({ ok: false, error: { id: "E_PERM_001" } } as never);
    renderField();
    const box = edit();
    fireEvent.change(box, { target: { value: "Zed New" } });
    save();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Zed New was created but not linked.",
    );
    fireEvent.blur(box);
    save();
    await waitFor(() => expect(updateDealAction).toHaveBeenCalledTimes(2));
    expect(createPersonAction).toHaveBeenCalledTimes(1);
  });

  it("fetches people again when reopened after a failed load", () => {
    people.current = { isError: true };
    renderField();
    fireEvent.click(screen.getByRole("button", { name: "Edit Person" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    refetchPeople.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Edit Person" }));
    expect(refetchPeople).toHaveBeenCalledTimes(1);
  });

  it("refreshes the deal's changelog after a switch", async () => {
    renderField();
    edit();
    fireEvent.mouseDown(screen.getByRole("button", { name: "Ann Inside" }));
    save();
    await waitFor(() =>
      expect(invalidateChangeLog).toHaveBeenCalledWith({ entityType: "deal", entityId: "d1" }),
    );
  });
});
