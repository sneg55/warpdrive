import { describe, expect, it, vi } from "vitest";
import type { NotificationRow } from "@/types/notification";

vi.mock("@/extensions/shared/notificationKinds", () => ({
  extensionNotificationKinds: ["parcel_delivered"],
}));

import { renderNotificationEmail } from "./email/render";
import { checkExtensionPayload } from "./extension";
import { notificationHref } from "./ui/deepLink";

const PAYLOAD = {
  kind: "parcel_delivered",
  title: "Parcel 42 was delivered",
  href: "/parcels/42?tab=log",
};

function row(payload: Record<string, unknown>, dealId: string | null = null): NotificationRow {
  return {
    id: "n1",
    userId: "u1",
    type: "extension",
    entityType: dealId === null ? null : "deal",
    entityId: dealId,
    actorId: null,
    payload,
    readAt: null,
    createdAt: "2030-01-07T08:00:00.000Z",
  };
}

const href = (item: NotificationRow) => notificationHref({ ...item, band: "today" });

describe("checkExtensionPayload", () => {
  it.each([
    ["/", "/"],
    ["/parcels/42?tab=log#latest", "/parcels/42?tab=log#latest"],
    ["/contacts?name=Renée", "/contacts?name=Ren%C3%A9e"],
    ["/parcels/big box", "/parcels/big%20box"],
  ])("accepts the in-app path %s as %s", (path, canonical) => {
    const checked = checkExtensionPayload({ ...PAYLOAD, href: path });
    expect(checked).toEqual({ ok: true, value: { ...PAYLOAD, href: canonical } });
  });

  it("drops fields the notification does not show", () => {
    const checked = checkExtensionPayload({ ...PAYLOAD, internalNote: "do not show" });
    expect(checked).toEqual({ ok: true, value: PAYLOAD });
  });

  it.each([
    "https://evil.example",
    "//evil.example/x",
    "/\\evil.example",
    "/\t/evil.example",
    "/\n/evil.example",
    "/par\tcels",
    "//warpdrive.invalid/x",
    "/\\warpdrive.invalid/x",
    "/.//evil.example",
    "/..//evil.example",
    "javascript:alert(1)",
    "deals/d1",
    "",
  ])("refuses the link %j", (path) => {
    const checked = checkExtensionPayload({ ...PAYLOAD, href: path });
    expect(checked.ok ? null : checked.error.id).toBe("E_NOTIF_004");
  });

  it("refuses a blank title and a kind no extension declares", () => {
    expect(checkExtensionPayload({ ...PAYLOAD, title: "  " }).ok).toBe(false);
    expect(checkExtensionPayload({ ...PAYLOAD, kind: "parcel_lost" }).ok).toBe(false);
  });
});

describe("a stored extension notification", () => {
  it("opens its own link rather than the record it hangs on", () => {
    expect(href(row(PAYLOAD, "d1"))).toBe("/parcels/42?tab=log");
  });

  it("never opens a stored link that leaves the app", () => {
    const tampered = { ...PAYLOAD, href: "//evil.example" };
    expect(href(row(tampered, "d1"))).toBe("/deals/d1");
    expect(href(row(tampered))).toBe("/");
    expect(renderNotificationEmail(row(tampered), "Jane").html).not.toContain("evil.example");
  });

  it("is canonicalized when read, like when it was written", () => {
    const raw = { ...PAYLOAD, href: "/contacts?name=Renée" };
    expect(href(row(raw))).toBe("/contacts?name=Ren%C3%A9e");
    expect(renderNotificationEmail(row(raw), "Jane").text).toContain(
      "https://app.example.com/contacts?name=Ren%C3%A9e",
    );
    expect(href(row({ ...PAYLOAD, href: "/.//evil.example" }))).toBe("/");
  });

  it("still opens once its kind is no longer declared", () => {
    expect(href(row({ ...PAYLOAD, kind: "parcel_retired" }))).toBe("/parcels/42?tab=log");
  });

  it("is emailed with its title and link", () => {
    const out = renderNotificationEmail(row(PAYLOAD), "Jane");
    expect(out.subject).toBe("Parcel 42 was delivered");
    expect(out.text).toContain("Parcel 42 was delivered");
    expect(out.text).toContain("https://app.example.com/parcels/42?tab=log");
  });
});
