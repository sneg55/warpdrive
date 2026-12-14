// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { ViewerTimeZoneProvider } from "@/lib/useViewerZone";
import { hydrationErrors } from "@/test/hydrationMismatch";
import type { EmailTimelineMessage } from "./entityMessageReads";

vi.mock("@/lib/trpc-client", () => ({
  trpc: {
    email: {
      message: { get: { useQuery: () => ({ data: undefined, isLoading: false, isError: false }) } },
    },
    useUtils: () => ({}),
  },
}));
vi.mock("@/components/shell/ActionErrorProvider", () => ({ useActionError: () => vi.fn() }));
vi.mock("./linkActions", () => ({ linkThread: vi.fn() }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("./ReaderMessageCard", () => ({ ReaderMessageCard: () => null }));
vi.mock("./ReaderActions", () => ({ ReaderActions: () => null }));

import { EmailTimelineCard } from "./EmailTimelineCard";

afterEach(() => {
  vi.unstubAllEnvs();
});

const message: EmailTimelineMessage = {
  messageId: "m1",
  threadId: "t1",
  subject: "Follow up",
  sentAt: "2026-08-18T17:04:00Z",
  createdAt: "2026-08-18T17:04:01Z",
  direction: "inbound",
  fromEmail: "chris@example.com",
  fromName: "Chris",
  toEmails: ["jenny@example.com"],
  snippet: "Hello",
  hasAttachment: false,
  canCompose: true,
};

function tree(zone: string | null): React.ReactElement {
  return (
    <ViewerTimeZoneProvider value={zone}>
      <EmailTimelineCard
        message={message}
        scope={{ kind: "deal", dealId: "d1" }}
        onUnlinked={() => {}}
      />
    </ViewerTimeZoneProvider>
  );
}

const zones = {
  serverZone: "Asia/Tokyo",
  clientZone: "America/New_York",
  serverNow: new Date("2026-08-18T17:04:20Z"),
  clientNow: new Date("2026-08-18T17:10:00Z"),
};

describe("EmailTimelineCard hydration", () => {
  it("does not mismatch without a stored zone", async () => {
    expect(await hydrationErrors(tree(null), zones)).toEqual([]);
  });

  it("does not mismatch with a stored zone", async () => {
    expect(await hydrationErrors(tree("Europe/Paris"), zones)).toEqual([]);
  });
});
