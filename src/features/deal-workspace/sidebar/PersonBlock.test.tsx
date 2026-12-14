// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import type { Person } from "@/db/schema";
import type { ContactPoint } from "@/types/contactPoint";
import { HideEmptyContext } from "./sectionFilter";

const { refresh, updatePersonAction, reportError } = vi.hoisted(() => ({
  refresh: vi.fn(),
  reportError: vi.fn(),
  updatePersonAction: vi.fn<() => Promise<MockActionResult<{ id: string }>>>(() =>
    Promise.resolve({ ok: true, value: { id: "p1" } }),
  ),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/features/contacts/actions", () => ({ updatePersonAction }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("@/components/shell/ActionErrorProvider", () => ({
  useActionError: () => reportError,
}));

import type { MockActionResult } from "@/test/actionResult";
import { PersonBlock } from "./PersonBlock";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const callArg = (index: number): unknown =>
  (updatePersonAction.mock.calls as unknown as unknown[][])[index]?.[0];

const blankPerson: Person = {
  id: "p1",
  name: "Person One",
  firstName: null,
  lastName: null,
  primaryEmail: null,
  phones: [],
  emails: [],
} as unknown as Person;

it("shows blank First name/Last name/Phone/Email rows when the section is not hiding empties", () => {
  render(
    <HideEmptyContext.Provider value={false}>
      <PersonBlock currency="USD" person={blankPerson} />
    </HideEmptyContext.Provider>,
  );
  expect(screen.getByText("First name")).toBeInTheDocument();
  expect(screen.getByText("Last name")).toBeInTheDocument();
  expect(screen.getByText("Phone")).toBeInTheDocument();
  expect(screen.getByText("Email")).toBeInTheDocument();
});

it("hides blank First name/Last name/Phone/Email rows when the funnel is hiding empties", () => {
  render(
    <HideEmptyContext.Provider value={true}>
      <PersonBlock currency="USD" person={blankPerson} />
    </HideEmptyContext.Provider>,
  );
  expect(screen.queryByText("First name")).not.toBeInTheDocument();
  expect(screen.queryByText("Last name")).not.toBeInTheDocument();
  expect(screen.queryByText("Phone")).not.toBeInTheDocument();
  expect(screen.queryByText("Email")).not.toBeInTheDocument();
  expect(screen.getByText("Name")).toBeInTheDocument();
});

it("a filled-in field stays visible even while the funnel is hiding empties", () => {
  render(
    <HideEmptyContext.Provider value={true}>
      <PersonBlock currency="USD" person={{ ...blankPerson, firstName: "Mia" }} />
    </HideEmptyContext.Provider>,
  );
  expect(screen.getByText("First name")).toBeInTheDocument();
  expect(screen.queryByText("Last name")).not.toBeInTheDocument();
});

it("does NOT report a failure when the write succeeded but router.refresh throws", async () => {
  refresh.mockImplementationOnce(() => {
    throw new Error("refresh interrupted");
  });
  render(<PersonBlock currency="USD" person={{ ...blankPerson, firstName: "Mia" }} />);

  fireEvent.click(screen.getByRole("button", { name: "Edit First name" }));
  fireEvent.change(screen.getByLabelText("editor-firstName"), { target: { value: "Mira" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  await waitFor(() => expect(updatePersonAction).toHaveBeenCalled());
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  await waitFor(() => expect(screen.queryByLabelText("editor-firstName")).not.toBeInTheDocument());
});

it("tells the surface a field was committed, so surface-owned reads can be refreshed", async () => {
  const onSaved = vi.fn();
  render(
    <PersonBlock currency="USD" person={{ ...blankPerson, firstName: "Mia" }} onSaved={onSaved} />,
  );

  fireEvent.click(screen.getByRole("button", { name: "Edit First name" }));
  fireEvent.change(screen.getByLabelText("editor-firstName"), { target: { value: "Mira" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
});

it("does not announce a save the server refused", async () => {
  updatePersonAction.mockResolvedValueOnce({ ok: false, error: { id: "E_PERM_001" } });
  const onSaved = vi.fn();
  render(
    <PersonBlock currency="USD" person={{ ...blankPerson, firstName: "Mia" }} onSaved={onSaved} />,
  );

  fireEvent.click(screen.getByRole("button", { name: "Edit First name" }));
  fireEvent.change(screen.getByLabelText("editor-firstName"), { target: { value: "Mira" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  await waitFor(() => expect(updatePersonAction).toHaveBeenCalled());
  expect(onSaved).not.toHaveBeenCalled();
});

it("renders Phone as a tel: link and Email as a mailto: link", () => {
  const person = {
    ...blankPerson,
    primaryEmail: "ava.bauer63@harborsystems.com",
    phones: [{ value: "+1 555 949 5107", primary: true }],
    emails: [{ value: "ava.bauer63@harborsystems.com", primary: true }],
  } as unknown as Person;
  render(<PersonBlock currency="USD" person={person} />);

  const phone = screen.getByRole("link", { name: "+1 555 949 5107" });
  expect(phone).toHaveAttribute("href", "tel:+15559495107");

  const email = screen.getByRole("link", { name: "ava.bauer63@harborsystems.com" });
  expect(email).toHaveAttribute("href", "mailto:ava.bauer63@harborsystems.com");
});

it("hides the Phone/Email rows whose built-in key is in the hidden set, keeps the rest", () => {
  const person = {
    ...blankPerson,
    firstName: "Mia",
    primaryEmail: "mia@acme.com",
    phones: [{ value: "+1 555 000 0000", primary: true }],
    emails: [{ value: "mia@acme.com", primary: true }],
  } as unknown as Person;
  render(<PersonBlock currency="USD" person={person} hidden={new Set(["phones"])} />);

  expect(screen.queryByText("Phone")).not.toBeInTheDocument();
  expect(screen.getByText("Email")).toBeInTheDocument();
  expect(screen.getByText("First name")).toBeInTheDocument();
  expect(screen.getByText("Name")).toBeInTheDocument();
});

it("hides the name-part rows whose built-in key is in the hidden set", () => {
  const person = { ...blankPerson, firstName: "Mia", lastName: "Bauer" } as unknown as Person;
  render(
    <PersonBlock currency="USD" person={person} hidden={new Set(["firstName", "lastName"])} />,
  );

  expect(screen.queryByText("First name")).not.toBeInTheDocument();
  expect(screen.queryByText("Last name")).not.toBeInTheDocument();
  expect(screen.getByText("Name")).toBeInTheDocument();
});

it("surfaces a permission-specific message when the edit is denied (E_PERM_001)", async () => {
  updatePersonAction.mockResolvedValueOnce({ ok: false, error: { id: "E_PERM_001" } });
  render(<PersonBlock currency="USD" person={{ ...blankPerson, firstName: "Mia" }} />);

  fireEvent.click(screen.getByRole("button", { name: "Edit First name" }));
  fireEvent.change(screen.getByLabelText("editor-firstName"), { target: { value: "Mira" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(/permission/i);
  expect(alert).not.toHaveTextContent("Couldn't save");
  expect(screen.getByLabelText("editor-firstName")).toBeInTheDocument();
});

it("hides the First name and Last name rows when hideNameParts is set (lead drawer parity)", () => {
  render(
    <HideEmptyContext.Provider value={false}>
      <PersonBlock
        currency="USD"
        person={{ ...blankPerson, firstName: "Mia", lastName: "Roe" }}
        hideNameParts
      />
    </HideEmptyContext.Provider>,
  );
  expect(screen.queryByText("First name")).not.toBeInTheDocument();
  expect(screen.queryByText("Last name")).not.toBeInTheDocument();
  expect(screen.getByText("Name")).toBeInTheDocument();
  expect(screen.getByText("Email")).toBeInTheDocument();
});

it("renders provided label chips under the section (PD's per-person Labels row)", () => {
  render(
    <HideEmptyContext.Provider value={false}>
      <PersonBlock
        currency="USD"
        person={blankPerson}
        labels={[{ name: "Hot", classes: "bg-red-100" }]}
      />
    </HideEmptyContext.Provider>,
  );
  expect(screen.getByText("Labels")).toBeInTheDocument();
  expect(screen.getByText("Hot")).toBeInTheDocument();
});

const multiPointPerson = {
  ...blankPerson,
  primaryEmail: "pat.scrimgeour@ottawa.ca",
  emails: [
    { label: "work", value: "pat.scrimgeour@ottawa.ca", primary: true },
    { label: "home", value: "pat@gmail.com", primary: false },
  ],
  phones: [
    { label: "work", value: "+1 555 111 2222", primary: true },
    { label: "mobile", value: "+1 555 333 4444", primary: false },
  ],
} as unknown as Person;

it("renders every stored email and phone, not just the primary", () => {
  render(<PersonBlock currency="USD" person={multiPointPerson} />);
  expect(screen.getByRole("link", { name: "pat.scrimgeour@ottawa.ca" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "pat@gmail.com" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "+1 555 111 2222" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "+1 555 333 4444" })).toBeInTheDocument();
});

it("shows an address held only in the primary_email column alongside the array", () => {
  const person = {
    ...blankPerson,
    primaryEmail: "column-only@acme.com",
    emails: [{ label: "work", value: "array@acme.com", primary: false }],
  } as unknown as Person;
  render(<PersonBlock currency="USD" person={person} />);
  expect(screen.getByRole("link", { name: "column-only@acme.com" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "array@acme.com" })).toBeInTheDocument();
});

it("edits a non-primary email and saves the whole array", async () => {
  render(<PersonBlock currency="USD" person={multiPointPerson} />);
  fireEvent.click(screen.getByRole("button", { name: "Edit Email" }));
  fireEvent.change(screen.getByLabelText("Email 2"), { target: { value: "pat@home.ca" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  await waitFor(() => expect(updatePersonAction).toHaveBeenCalled());
  expect(callArg(0)).toEqual({
    id: "p1",
    emails: [
      { label: "work", value: "pat.scrimgeour@ottawa.ca", primary: true },
      { label: "home", value: "pat@home.ca", primary: false },
    ],
  });
});

it("adds a second email without dropping the first", async () => {
  const person = {
    ...blankPerson,
    primaryEmail: "one@acme.com",
    emails: [{ label: "work", value: "one@acme.com", primary: true }],
  } as unknown as Person;
  render(<PersonBlock currency="USD" person={person} />);
  fireEvent.click(screen.getByRole("button", { name: "Edit Email" }));
  fireEvent.click(screen.getByRole("button", { name: "+ Add email" }));
  fireEvent.change(screen.getByLabelText("Email 2"), { target: { value: "two@acme.com" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  await waitFor(() => expect(updatePersonAction).toHaveBeenCalled());
  expect(callArg(0)).toEqual({
    id: "p1",
    emails: [
      { label: "work", value: "one@acme.com", primary: true },
      { label: "Work", value: "two@acme.com", primary: false },
    ],
  });
});

it("promotes a non-primary email so the derived primary_email follows it", async () => {
  render(<PersonBlock currency="USD" person={multiPointPerson} />);
  fireEvent.click(screen.getByRole("button", { name: "Edit Email" }));
  fireEvent.click(screen.getByRole("radio", { name: "Make email 2 primary" }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  await waitFor(() => expect(updatePersonAction).toHaveBeenCalled());
  const emails = (callArg(0) as { emails: ContactPoint[] }).emails;
  expect(emails.find((e) => e.primary)?.value).toBe("pat@gmail.com");
});

it("shows a label badge per email and phone point with the canonical spelling", () => {
  render(<PersonBlock currency="USD" person={multiPointPerson} />);
  expect(screen.getByRole("button", { name: "Email 1 label" })).toHaveTextContent("Work");
  expect(screen.getByRole("button", { name: "Email 2 label" })).toHaveTextContent("Home");
  expect(screen.getByRole("button", { name: "Phone 1 label" })).toHaveTextContent("Work");
  expect(screen.getByRole("button", { name: "Phone 2 label" })).toHaveTextContent("Mobile");
});

it("switches an email label from its badge menu and saves the whole array", async () => {
  const user = userEvent.setup();
  render(<PersonBlock currency="USD" person={multiPointPerson} />);
  await user.click(screen.getByRole("button", { name: "Email 2 label" }));
  await user.click(await screen.findByRole("menuitemradio", { name: "Work" }));

  await waitFor(() => expect(updatePersonAction).toHaveBeenCalled());
  expect(callArg(0)).toEqual({
    id: "p1",
    emails: [
      { label: "work", value: "pat.scrimgeour@ottawa.ca", primary: true },
      { label: "Work", value: "pat@gmail.com", primary: false },
    ],
  });
});

it("switches a phone label from its badge menu and saves the whole array", async () => {
  const user = userEvent.setup();
  render(<PersonBlock currency="USD" person={multiPointPerson} />);
  await user.click(screen.getByRole("button", { name: "Phone 2 label" }));
  await user.click(await screen.findByRole("menuitemradio", { name: "Home" }));

  await waitFor(() => expect(updatePersonAction).toHaveBeenCalled());
  expect(callArg(0)).toEqual({
    id: "p1",
    phones: [
      { label: "work", value: "+1 555 111 2222", primary: true },
      { label: "Home", value: "+1 555 333 4444", primary: false },
    ],
  });
});

it("reports a failed label save instead of dropping it", async () => {
  updatePersonAction.mockResolvedValueOnce({ ok: false, error: { id: "E_PERM_001" } });
  const user = userEvent.setup();
  render(<PersonBlock currency="USD" person={multiPointPerson} />);
  await user.click(screen.getByRole("button", { name: "Phone 2 label" }));
  await user.click(await screen.findByRole("menuitemradio", { name: "Home" }));

  await waitFor(() => expect(reportError).toHaveBeenCalledWith({ id: "E_PERM_001" }));
});

it("offers only the labels that fit the kind in the badge menu", async () => {
  const user = userEvent.setup();
  render(<PersonBlock currency="USD" person={multiPointPerson} />);
  await user.click(screen.getByRole("button", { name: "Email 1 label" }));
  expect(screen.getByRole("menuitemradio", { name: "Work" })).toBeInTheDocument();
  expect(screen.getByRole("menuitemradio", { name: "Home" })).toBeInTheDocument();
  expect(screen.getByRole("menuitemradio", { name: "Other" })).toBeInTheDocument();
  expect(screen.queryByRole("menuitemradio", { name: "Mobile" })).not.toBeInTheDocument();
});
