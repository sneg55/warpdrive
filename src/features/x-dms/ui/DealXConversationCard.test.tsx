// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DealXConversation, DealXMessages } from "../dealTypes";

const queryArgs = vi.fn();
let messagesResult: { data?: DealXMessages; isLoading: boolean; isError: boolean } = {
  isLoading: false,
  isError: false,
};

vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    xDms: {
      dealMessages: {
        useQuery: (input: unknown) => {
          queryArgs(input);
          return { ...messagesResult, refetch: vi.fn() };
        },
      },
    },
  },
}));

import { DealXConversationCard } from "./DealXConversationCard";

afterEach(() => {
  cleanup();
  queryArgs.mockClear();
  messagesResult = { isLoading: false, isError: false };
});

function conversation(over: Partial<DealXConversation> = {}): DealXConversation {
  return {
    id: "c1",
    accountId: "a1",
    accountUsername: "E8Affiliates",
    participantUsername: "creator_one",
    participantName: "Creator One",
    participantAvatarUrl: null,
    encrypted: false,
    snippet: "here is the form",
    lastMessageAt: "2026-11-01T11:00:00.000Z",
    messageCount: 2,
    isMember: false,
    archived: false,
    ...over,
  };
}

describe("DealXConversationCard", () => {
  it("names the contact, the brand account and the message count, with the snippet", () => {
    render(<DealXConversationCard conversation={conversation()} dealId="d1" />);
    expect(screen.getByRole("heading", { name: "Creator One" })).toBeInTheDocument();
    expect(screen.getByText("@creator_one")).toBeInTheDocument();
    expect(screen.getByText("via @E8Affiliates")).toBeInTheDocument();
    expect(screen.getByText("2 messages")).toBeInTheDocument();
    expect(screen.getByText("here is the form")).toBeInTheDocument();
  });

  it("loads the messages only once expanded and shows them", async () => {
    messagesResult = {
      isLoading: false,
      isError: false,
      data: {
        encrypted: false,
        messages: [
          {
            id: "m1",
            direction: "inbound",
            text: "hi there",
            hasMedia: false,
            sentAt: "2026-11-01T10:00:00.000Z",
            sentByFirstName: null,
            unreadable: false,
          },
        ],
      },
    };
    render(<DealXConversationCard conversation={conversation()} dealId="d1" />);
    expect(queryArgs).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Show messages" }));
    expect(queryArgs).toHaveBeenLastCalledWith({ dealId: "d1", conversationId: "c1" });
    expect(screen.getByText("hi there")).toBeInTheDocument();
  });

  it("links to the inbox conversation only for X account members", () => {
    const { rerender } = render(
      <DealXConversationCard conversation={conversation()} dealId="d1" />,
    );
    expect(screen.queryByRole("link", { name: "Open in inbox" })).toBeNull();
    rerender(<DealXConversationCard conversation={conversation({ isMember: true })} dealId="d1" />);
    expect(screen.getByRole("link", { name: "Open in inbox" })).toHaveAttribute(
      "href",
      "/inbox/x/a1/c1",
    );
  });

  it("opens an archived conversation in the archive view", () => {
    render(
      <DealXConversationCard
        conversation={conversation({ isMember: true, archived: true })}
        dealId="d1"
      />,
    );
    expect(screen.getByRole("link", { name: "Open in inbox" })).toHaveAttribute(
      "href",
      "/inbox/x/a1/c1?view=archived",
    );
  });

  it("falls back to the username when X has no display name", () => {
    render(
      <DealXConversationCard
        conversation={conversation({ participantName: null, encrypted: true, snippet: null })}
        dealId="d1"
      />,
    );
    expect(screen.getByRole("heading", { name: "@creator_one" })).toBeInTheDocument();
    expect(screen.getByText("Encrypted")).toBeInTheDocument();
  });
});
