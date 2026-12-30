// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import {
  INTERFACE_PREFS_DEFAULT,
  InterfacePrefsProvider,
} from "@/features/identity/InterfacePrefsProvider";
import { ActivityRow } from "./ActivityRow";
import type { ActivityTableRow } from "./activityRows";

vi.mock("@/features/identity/OwnerBadge", () => ({ OwnerBadge: () => null }));

afterEach(cleanup);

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
  personId: "p1",
  personName: "Jane",
  personEmail: null,
  personPhone: "+15558108470",
  orgId: null,
  orgName: null,
};

it("writes the phone in the US format and dials the stored number", () => {
  render(
    <InterfacePrefsProvider value={{ ...INTERFACE_PREFS_DEFAULT, usPhoneFormat: true }}>
      <table>
        <tbody>
          <ActivityRow
            row={row}
            selected={false}
            onToggleSelect={() => {}}
            onToggleDone={() => {}}
            donePending={false}
            onRowClick={() => {}}
            cursor={false}
            zone="UTC"
          />
        </tbody>
      </table>
    </InterfacePrefsProvider>,
  );
  expect(screen.getByRole("link", { name: "(555) 810-8470" })).toHaveAttribute(
    "href",
    "tel:+15558108470",
  );
});
