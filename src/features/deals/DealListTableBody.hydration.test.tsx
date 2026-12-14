// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { ViewerTimeZoneProvider } from "@/lib/useViewerZone";
import { hydrationErrors } from "@/test/hydrationMismatch";
import { DealListTableBody } from "./DealListTableBody";
import type { DealListRow } from "./dealListTypes";

afterEach(() => {
  vi.unstubAllEnvs();
});

const row = {
  id: "d1",
  title: "Deal",
  stageId: "s1",
  status: "open",
  value: null,
  orgId: null,
  orgName: null,
  personName: null,
  ownerName: null,
  ownerAvatarUrl: null,
  expectedCloseDate: "2026-09-01",
  nextActivityAt: "2026-08-31T15:30:00Z",
  customFields: {},
} as unknown as DealListRow;

const columns = [
  { key: "expectedCloseDate", header: "Close" },
  { key: "nextActivity", header: "Next" },
];

function tree(zone: string | null): React.ReactElement {
  return (
    <ViewerTimeZoneProvider value={zone}>
      <table>
        <DealListTableBody
          rowWindow={{ visible: [row], hasMore: false, remaining: 0, showMore: () => {} }}
          rowCount={1}
          visibleColumns={columns}
          colSpan={3}
          selected={new Set()}
          onToggleRow={() => {}}
          stageNameById={new Map()}
          editingId={null}
          onStartEdit={() => {}}
          onCancelEdit={() => {}}
          onCommitTitle={() => {}}
          currency="USD"
        />
      </table>
    </ViewerTimeZoneProvider>
  );
}

const zones = { serverZone: "Pacific/Kiritimati", clientZone: "Pacific/Pago_Pago" };

describe("DealListTableBody hydration", () => {
  it("does not mismatch without a stored zone", async () => {
    expect(await hydrationErrors(tree(null), zones)).toEqual([]);
  });

  it("does not mismatch with a stored zone", async () => {
    expect(await hydrationErrors(tree("Europe/Paris"), zones)).toEqual([]);
  });
});
