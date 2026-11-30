// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DealXConversation } from "@/features/x-dms/dealTypes";

vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    intercom: { list: { useQuery: () => ({ data: undefined }) } },
    brevo: { list: { useQuery: () => ({ data: undefined }) } },
    xDms: { dealConversations: { useQuery: () => ({ data: undefined }) } },
    files: { listForEntity: { useQuery: () => ({ data: [] }) } },
    collaboration: {
      listNotes: { useQuery: () => ({ data: [] }) },
      listChangeLog: { useQuery: () => ({ data: [] }) },
    },
    email: {
      listMessagesForDeal: { useQuery: () => ({ data: [] }) },
      drafts: { listForDeal: { useQuery: () => ({ data: [] }) } },
    },
    useUtils: () => ({}),
  },
}));

const conversation: DealXConversation = {
  id: "c1",
  accountId: "a1",
  accountUsername: "E8Affiliates",
  participantUsername: "creator_one",
  participantName: "Creator One",
  participantAvatarUrl: null,
  encrypted: false,
  snippet: "hi",
  lastMessageAt: "2026-11-01T11:00:00.000Z",
  messageCount: 2,
  isMember: false,
  archived: false,
};
const hookDeal = vi.fn();
let xState: { enabled: boolean; conversations: DealXConversation[]; status: string } = {
  enabled: true,
  conversations: [conversation],
  status: "success",
};
vi.mock("@/features/x-dms/useDealXConversations", () => ({
  useDealXConversations: (dealId: string) => {
    hookDeal(dealId);
    return xState;
  },
}));
const cardDeal = vi.fn();
vi.mock("@/features/x-dms/ui/DealXConversationCard", () => ({
  DealXConversationCard: (props: { conversation: DealXConversation; dealId: string }) => {
    cardDeal(props.dealId);
    return <div data-testid="x-card">{props.conversation.participantName}</div>;
  },
}));

import { WorkspaceTabs } from "./tabs";

afterEach(() => {
  cleanup();
  xState = { enabled: true, conversations: [conversation], status: "success" };
});

const deal = {
  id: "d1",
  title: "Deal",
  personId: "p1",
  createdAt: new Date("2026-08-18T17:03:00Z"),
} as unknown as Parameters<typeof WorkspaceTabs>[0]["deal"];

function renderTabs(tab: "x" | "all" | "email") {
  return render(
    <WorkspaceTabs
      deal={deal}
      tab={tab}
      onTab={() => {}}
      activities={[]}
      stages={[]}
      createdActorName="Jenny"
    />,
  );
}

describe("deal workspace X conversations", () => {
  it("shows the deal's X conversations under an X tab and counts them", () => {
    renderTabs("x");
    expect(hookDeal).toHaveBeenCalledWith("d1");
    expect(screen.getByRole("tab", { name: "X (1)" })).toBeInTheDocument();
    expect(screen.getByTestId("x-card")).toHaveTextContent("Creator One");
    expect(cardDeal).toHaveBeenCalledWith("d1");
  });

  it("shows the conversation under All but not under Email", () => {
    renderTabs("all");
    expect(screen.getByTestId("x-card")).toBeInTheDocument();
    cleanup();
    renderTabs("email");
    expect(screen.queryByTestId("x-card")).toBeNull();
  });

  it("says the X messages could not be loaded instead of claiming there are none", () => {
    xState = { enabled: true, conversations: [], status: "error" };
    renderTabs("x");
    expect(screen.getByText("Couldn't load X messages for this deal.")).toBeInTheDocument();
    expect(screen.queryByText("No X messages with this contact yet.")).toBeNull();
  });

  it("says the X messages are loading while the read is in flight", () => {
    xState = { enabled: true, conversations: [], status: "pending" };
    renderTabs("x");
    expect(screen.getByText("Loading X messages...")).toBeInTheDocument();
  });

  it("has no X tab when X DMs are off", () => {
    xState = { enabled: false, conversations: [], status: "success" };
    renderTabs("all");
    expect(screen.queryByRole("tab", { name: /^X/ })).toBeNull();
  });
});
