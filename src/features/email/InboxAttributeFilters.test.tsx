// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    mailLabels: {
      list: {
        useQuery: () => ({
          data: [
            { id: "l1", key: "to_do", name: "To do", color: "orange", order: 0 },
            { id: "l2", key: "label_9f", name: "VIP", color: "red", order: 1 },
          ],
        }),
      },
    },
  },
}));

import type { InboxFilter } from "./emailReads";
import { InboxAttributeFilters } from "./InboxAttributeFilters";
import { type AttributeFilterState, NO_ATTRIBUTE_FILTER } from "./threadAttributeFilter";

beforeAll(() => {
  Element.prototype.scrollIntoView = () => {};
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => {};
});

afterEach(cleanup);

const noop = (): void => {};

describe("InboxAttributeFilters", () => {
  it("renders a follow-up and a label filter", () => {
    render(<InboxAttributeFilters value={NO_ATTRIBUTE_FILTER} onChange={noop} />);
    expect(screen.getByLabelText("Follow-up status filter")).toBeInTheDocument();
    expect(screen.getByLabelText("Label filter")).toBeInTheDocument();
  });

  it("reflects the selected follow-up status", () => {
    render(
      <InboxAttributeFilters
        value={{ ...NO_ATTRIBUTE_FILTER, followUp: "waiting" }}
        onChange={noop}
      />,
    );
    expect(screen.getByLabelText("Follow-up status filter")).toHaveTextContent("Waiting");
  });

  it("reflects the selected label", () => {
    render(
      <InboxAttributeFilters value={{ ...NO_ATTRIBUTE_FILTER, label: "to_do" }} onChange={noop} />,
    );
    expect(screen.getByLabelText("Label filter")).toHaveTextContent("To do");
  });

  it("filters by a label people created", async () => {
    const onChange = vi.fn<(next: AttributeFilterState) => void>();
    render(<InboxAttributeFilters value={NO_ATTRIBUTE_FILTER} onChange={onChange} />);
    const user = userEvent.setup();
    await user.click(screen.getByLabelText("Label filter"));
    await user.click(await screen.findByRole("option", { name: "VIP" }));
    expect(onChange).toHaveBeenCalledWith({ ...NO_ATTRIBUTE_FILTER, label: "label_9f" });
  });

  it("renders the quick-filter controls", () => {
    render(<InboxAttributeFilters value={NO_ATTRIBUTE_FILTER} onChange={noop} />);
    expect(screen.getByLabelText("Has attachment")).toBeInTheDocument();
    expect(screen.getByLabelText("Unread only")).toBeInTheDocument();
    expect(screen.getByLabelText("Date range")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear" })).toBeInTheDocument();
  });

  it("toggling Has attachment calls onChange with hasAttachment true", () => {
    const onChange = vi.fn<(next: AttributeFilterState) => void>();
    render(<InboxAttributeFilters value={NO_ATTRIBUTE_FILTER} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText("Has attachment"));
    expect(onChange).toHaveBeenCalledWith({ ...NO_ATTRIBUTE_FILTER, hasAttachment: true });
  });

  it("toggling Unread only calls onChange with unreadOnly true", () => {
    const onChange = vi.fn<(next: AttributeFilterState) => void>();
    render(<InboxAttributeFilters value={NO_ATTRIBUTE_FILTER} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText("Unread only"));
    expect(onChange).toHaveBeenCalledWith({ ...NO_ATTRIBUTE_FILTER, unreadOnly: true });
  });

  it("reflects the selected date range", () => {
    render(
      <InboxAttributeFilters value={{ ...NO_ATTRIBUTE_FILTER, dateRange: "7d" }} onChange={noop} />,
    );
    expect(screen.getByLabelText("Date range")).toHaveTextContent("Last 7 days");
  });

  it("renders the quick-filter dropdown trigger (shadcn, not a native select)", () => {
    render(<InboxAttributeFilters value={NO_ATTRIBUTE_FILTER} onChange={noop} />);
    const trigger = screen.getByRole("button", { name: "More filters" });
    expect(trigger).toBeInTheDocument();
    expect(document.querySelector("select")).toBeNull();
  });

  it("opens the dropdown and lists the new server-side filter options", async () => {
    const user = userEvent.setup();
    render(<InboxAttributeFilters value={NO_ATTRIBUTE_FILTER} onChange={noop} />);
    await user.click(screen.getByRole("button", { name: "More filters" }));
    for (const label of [
      "Shared",
      "Private",
      "Tracked emails",
      "To: me",
      "From an existing contact",
      "Linked with an open deal",
    ]) {
      expect(await screen.findByRole("menuitemradio", { name: label })).toBeInTheDocument();
    }
  });

  it("selecting a quick-filter option calls onQuickFilterChange with that filter", async () => {
    const user = userEvent.setup();
    const onQuickFilterChange = vi.fn<(next: InboxFilter) => void>();
    render(
      <InboxAttributeFilters
        value={NO_ATTRIBUTE_FILTER}
        onChange={noop}
        quickFilter="all"
        onQuickFilterChange={onQuickFilterChange}
      />,
    );
    await user.click(screen.getByRole("button", { name: "More filters" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Shared" }));
    expect(onQuickFilterChange).toHaveBeenCalledWith("shared");
  });

  it("reflects the active quick-filter as the checked radio option", async () => {
    const user = userEvent.setup();
    render(
      <InboxAttributeFilters
        value={NO_ATTRIBUTE_FILTER}
        onChange={noop}
        quickFilter="tracked"
        onQuickFilterChange={noop}
      />,
    );
    await user.click(screen.getByRole("button", { name: "More filters" }));
    expect(await screen.findByRole("menuitemradio", { name: "Tracked emails" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("Clear resets to NO_ATTRIBUTE_FILTER", () => {
    const onChange = vi.fn<(next: AttributeFilterState) => void>();
    render(
      <InboxAttributeFilters
        value={{ ...NO_ATTRIBUTE_FILTER, hasAttachment: true, unreadOnly: true, dateRange: "30d" }}
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(onChange).toHaveBeenCalledWith(NO_ATTRIBUTE_FILTER);
  });

  it("Clear also resets the quick filter to all", () => {
    const onQuickFilterChange = vi.fn<(next: InboxFilter) => void>();
    render(
      <InboxAttributeFilters
        value={{ ...NO_ATTRIBUTE_FILTER, unreadOnly: true }}
        onChange={noop}
        quickFilter="private"
        onQuickFilterChange={onQuickFilterChange}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(onQuickFilterChange).toHaveBeenCalledWith("all");
  });
});
