// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Organization } from "@/db/schema";
import { HideEmptyContext } from "./sectionFilter";

const { refresh, updateOrgAction } = vi.hoisted(() => ({
  refresh: vi.fn(),
  updateOrgAction: vi.fn(() => Promise.resolve({ ok: true, value: { id: "o1" } })),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/features/contacts/actions", () => ({ updateOrgAction }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));

import { OrgBlock } from "./OrgBlock";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const blankOrg: Organization = {
  id: "o1",
  name: "Org One",
  domain: null,
  industry: null,
  employeeCount: null,
  annualRevenue: null,
  linkedinUrl: null,
  address: null,
} as unknown as Organization;

it("renders Website as an https link (adding scheme) and LinkedIn as its url, opening in a new tab", () => {
  const org = {
    ...blankOrg,
    domain: "uniondynamics.com",
    linkedinUrl: "https://www.linkedin.com/company/uniondynamics",
  } as unknown as Organization;
  render(<OrgBlock currency="USD" org={org} />);

  const website = screen.getByRole("link", { name: "uniondynamics.com" });
  expect(website).toHaveAttribute("href", "https://uniondynamics.com");
  expect(website).toHaveAttribute("target", "_blank");
  expect(website).toHaveAttribute("rel", "noopener noreferrer");

  const linkedin = screen.getByRole("link", {
    name: "https://www.linkedin.com/company/uniondynamics",
  });
  expect(linkedin).toHaveAttribute("href", "https://www.linkedin.com/company/uniondynamics");
});

it("shows blank firmographic rows when the section is not hiding empties", () => {
  render(
    <HideEmptyContext.Provider value={false}>
      <OrgBlock currency="USD" org={blankOrg} />
    </HideEmptyContext.Provider>,
  );
  expect(screen.getByText("Website")).toBeInTheDocument();
  expect(screen.getByText("LinkedIn")).toBeInTheDocument();
  expect(screen.getByText("Industry")).toBeInTheDocument();
  expect(screen.getByText("Annual revenue")).toBeInTheDocument();
  expect(screen.getByText("Number of employees")).toBeInTheDocument();
  expect(screen.getByText("Address")).toBeInTheDocument();
});

it("hides blank firmographic rows when the funnel is hiding empties", () => {
  render(
    <HideEmptyContext.Provider value={true}>
      <OrgBlock currency="USD" org={blankOrg} />
    </HideEmptyContext.Provider>,
  );
  expect(screen.queryByText("Website")).not.toBeInTheDocument();
  expect(screen.queryByText("LinkedIn")).not.toBeInTheDocument();
  expect(screen.queryByText("Industry")).not.toBeInTheDocument();
  expect(screen.queryByText("Annual revenue")).not.toBeInTheDocument();
  expect(screen.queryByText("Number of employees")).not.toBeInTheDocument();
  expect(screen.queryByText("Address")).not.toBeInTheDocument();
  expect(screen.getByText("Name")).toBeInTheDocument();
});

it("edits the Address as a composite of subfields, saving a merged address object", async () => {
  const org = {
    ...blankOrg,
    address: { street: "1 Main St", city: "Springfield" },
  } as unknown as Organization;
  render(<OrgBlock currency="USD" org={org} />);

  fireEvent.click(screen.getByRole("button", { name: "Edit Address" }));
  fireEvent.change(screen.getByLabelText("City"), { target: { value: "Portland" } });
  fireEvent.change(screen.getByLabelText("Postal code"), { target: { value: "97201" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  await waitFor(() =>
    expect(updateOrgAction).toHaveBeenCalledWith(
      {
        id: "o1",
        address: { street: "1 Main St", city: "Portland", postal: "97201" },
      },
      "csrf",
    ),
  );
});

it("edits the address house number and street and saves them", async () => {
  const org = {
    ...blankOrg,
    address: { houseNumber: "42", street: "Main Street", city: "Springfield" },
  } as unknown as Organization;
  render(<OrgBlock currency="USD" org={org} />);

  fireEvent.click(screen.getByRole("button", { name: "Edit Address" }));
  fireEvent.change(screen.getByLabelText("House number"), { target: { value: "43" } });
  fireEvent.change(screen.getByLabelText("Street"), { target: { value: "Elm Road" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  await waitFor(() =>
    expect(updateOrgAction).toHaveBeenCalledWith(
      {
        id: "o1",
        address: { houseNumber: "43", street: "Elm Road", city: "Springfield" },
      },
      "csrf",
    ),
  );
});

it("a filled-in field stays visible even while the funnel is hiding empties", () => {
  render(
    <HideEmptyContext.Provider value={true}>
      <OrgBlock currency="USD" org={{ ...blankOrg, industry: "Media" }} />
    </HideEmptyContext.Provider>,
  );
  expect(screen.getByText("Industry")).toBeInTheDocument();
  expect(screen.queryByText("Website")).not.toBeInTheDocument();
});

it("hides a built-in firmographic row whose key is in the hidden set, keeps the rest", () => {
  const org = {
    ...blankOrg,
    domain: "acme.com",
    industry: "Media",
    annualRevenue: "1000000",
    employeeCount: 42,
  } as unknown as Organization;
  render(<OrgBlock currency="USD" org={org} hidden={new Set(["industry", "annualRevenue"])} />);

  expect(screen.queryByText("Industry")).not.toBeInTheDocument();
  expect(screen.queryByText("Annual revenue")).not.toBeInTheDocument();
  expect(screen.getByText("Website")).toBeInTheDocument();
  expect(screen.getByText("Number of employees")).toBeInTheDocument();
  expect(screen.getByText("Name")).toBeInTheDocument();
});

it("renders provided label chips under the section (PD's per-organization Labels row)", () => {
  render(
    <HideEmptyContext.Provider value={false}>
      <OrgBlock
        currency="USD"
        org={blankOrg}
        labels={[{ name: "Partner", classes: "bg-blue-100" }]}
      />
    </HideEmptyContext.Provider>,
  );
  expect(screen.getByText("Labels")).toBeInTheDocument();
  expect(screen.getByText("Partner")).toBeInTheDocument();
});

it("shows annual revenue grouped and edits the stored number", () => {
  render(<OrgBlock currency="USD" org={{ ...blankOrg, annualRevenue: "47600000.00" }} />);
  expect(screen.getByText("47,600,000")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Edit Annual revenue" }));
  expect(screen.getByDisplayValue("47600000.00")).toBeInTheDocument();
});
