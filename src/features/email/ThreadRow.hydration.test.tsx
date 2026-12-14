// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { useMountedViewerZone } from "@/lib/useMountedViewerZone";
import { ViewerTimeZoneProvider } from "@/lib/useViewerZone";
import { hydrationErrors } from "@/test/hydrationMismatch";
import type { InboxThread } from "./emailReads";

vi.mock("@/components/shell/ActionErrorProvider", () => ({ useActionError: () => vi.fn() }));
vi.mock("./folderActions", () => ({
  archiveThreadAction: vi.fn(),
  unarchiveThreadAction: vi.fn(),
}));
vi.mock("./threadVisibilityActions", () => ({ setThreadVisibilityAction: vi.fn() }));
vi.mock("@/utils/csrfCookie", () => ({ readCsrfToken: () => "csrf" }));
vi.mock("@/lib/trpc-client", () => ({
  trpc: { mailLabels: { list: { useQuery: () => ({ data: [] }) } } },
}));

import { ThreadRow } from "./ThreadRow";

afterEach(() => {
  vi.unstubAllEnvs();
});

const thread: InboxThread = {
  id: "t1",
  subject: "Hello",
  lastMessageAt: "2026-07-02T15:30:00Z",
  personId: "p1",
  dealId: null,
  visibility: "private",
  unread: false,
  followUpStatus: null,
  labels: [],
  isOwner: false,
  senderEmail: null,
  senderName: null,
  snippet: null,
  hasAttachment: false,
};

function MountedZoneRow(): React.ReactNode {
  const zone = useMountedViewerZone();
  return (
    <ThreadRow
      thread={thread}
      folder="inbox"
      active={false}
      selected={false}
      onToggleSelected={() => {}}
      onOpen={() => {}}
      onArchiveDone={() => Promise.resolve()}
      zone={zone}
    />
  );
}

function tree(zone: string | null): React.ReactElement {
  return (
    <ViewerTimeZoneProvider value={zone}>
      <ul>
        <MountedZoneRow />
      </ul>
    </ViewerTimeZoneProvider>
  );
}

const zones = { serverZone: "Asia/Tokyo", clientZone: "America/New_York" };

describe("ThreadRow hydration", () => {
  it("does not mismatch without a stored zone", async () => {
    expect(await hydrationErrors(tree(null), zones)).toEqual([]);
  });

  it("does not mismatch with a stored zone", async () => {
    expect(await hydrationErrors(tree("Europe/Paris"), zones)).toEqual([]);
  });
});
