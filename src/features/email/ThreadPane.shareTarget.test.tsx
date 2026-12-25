// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const seen = vi.hoisted(() => ({ reader: vi.fn<(props: { shareTarget?: unknown }) => void>() }));

vi.mock("./ReaderActions", () => ({
  ReaderActions: (props: { shareTarget?: unknown }) => {
    seen.reader(props);
    return null;
  },
}));
vi.mock("./readActions", () => ({
  markThreadReadAction: () => Promise.resolve({ ok: false }),
  markThreadUnreadAction: vi.fn(),
}));
vi.mock("./ReaderTopBar", () => ({ ReaderTopBar: () => null }));
vi.mock("./InboxReaderSidebar", () => ({ InboxReaderSidebar: () => null }));
vi.mock("./ReaderMessageCard", () => ({ ReaderMessageCard: () => null }));
vi.mock("./ThreadFollowUpControls", () => ({ ThreadFollowUpControls: () => null }));
vi.mock("./ThreadPrivacyToggle", () => ({ ThreadPrivacyToggle: () => null }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    email: {
      thread: {
        get: {
          useQuery: () => ({
            data: {
              thread: { id: "t1", subject: "Renewal", dealId: "d1", personId: "p1", labels: [] },
              messages: [
                {
                  providerMessageId: "m1",
                  direction: "inbound",
                  fromEmail: "jane@x.test",
                  toEmails: ["me@x.test"],
                  ccEmails: [],
                },
              ],
              accountId: "a1",
              canCompose: true,
              ownerEmail: "me@x.test",
              personName: "Jane",
              dealTitle: "Acme",
            },
            refetch: vi.fn(),
          }),
        },
      },
    },
    useUtils: () => ({}),
  },
}));

import { ThreadPane } from "./ThreadPane";

afterEach(cleanup);

describe("ThreadPane, replying on a linked thread", () => {
  it("offers meeting links the thread's deal and person", () => {
    render(<ThreadPane threadId="t1" trackingBadge={null} />);

    expect(seen.reader.mock.lastCall?.[0].shareTarget).toEqual({ dealId: "d1", personId: "p1" });
  });
});
