// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { useViewerZone, ViewerTimeZoneProvider } from "@/lib/useViewerZone";
import { hydrationErrors } from "@/test/hydrationMismatch";
import { ActivityRow } from "./ActivityRow";
import type { ActivityTableRow } from "./activityRows";

vi.mock("@/features/identity/OwnerBadge", () => ({ OwnerBadge: () => null }));

afterEach(() => {
  vi.unstubAllEnvs();
});

const row: ActivityTableRow = {
  id: "a1",
  subject: "Call",
  typeKey: "call",
  priority: null,
  done: true,
  dueAtIso: "2026-08-31T15:30:00Z",
  allDay: false,
  durationMinutes: null,
  location: null,
  assigneeId: "u1",
  assigneeName: "Ann",
  assigneeAvatarUrl: null,
  ownerName: "Ann",
  dealId: null,
  dealTitle: null,
  leadId: null,
  leadTitle: null,
  personId: null,
  personName: null,
  personEmail: null,
  personPhone: null,
  orgId: null,
  orgName: null,
};

function ViewerZoneRow({ activity = row }: { activity?: ActivityTableRow }): React.ReactNode {
  const zone = useViewerZone();
  return (
    <ActivityRow
      row={activity}
      selected={false}
      onToggleSelect={() => {}}
      onToggleDone={() => {}}
      donePending={false}
      onRowClick={() => {}}
      cursor={false}
      zone={zone}
    />
  );
}

function tree(zone: string | null, activity: ActivityTableRow = row): React.ReactElement {
  return (
    <ViewerTimeZoneProvider value={zone}>
      <table>
        <tbody>
          <ViewerZoneRow activity={activity} />
        </tbody>
      </table>
    </ViewerTimeZoneProvider>
  );
}

const zones = { serverZone: "Asia/Tokyo", clientZone: "America/New_York" };

describe("ActivityRow hydration", () => {
  it("does not mismatch when the server and browser zones differ and no zone is stored", async () => {
    expect(await hydrationErrors(tree(null), zones)).toEqual([]);
  });

  it("does not mismatch with a stored zone", async () => {
    expect(await hydrationErrors(tree("Europe/Paris"), zones)).toEqual([]);
  });

  it.each([
    null,
    "Europe/Paris",
  ])("does not mismatch an open activity whose overdue state flips between server and client clocks (stored zone %s)", async (zone) => {
    const open = { ...row, done: false };
    const errors = await hydrationErrors(tree(zone, open), {
      ...zones,
      serverNow: new Date("2026-08-31T15:00:00Z"),
      clientNow: new Date("2026-08-31T16:00:00Z"),
    });
    expect(errors).toEqual([]);
  });
});
