import { describe, expect, it } from "vitest";
import { recordsPublicPage } from "./publicPageEvents";

const TOKEN = `${"Ab_-".repeat(10)}xyz`;
const event = (properties: Record<string, unknown>) => ({ event: "e", properties });

describe("recordsPublicPage", () => {
  it.each(["/book/x", "/booking/x"])("is true for anything sent while on %s", (path) => {
    expect(recordsPublicPage(event({}), path)).toBe(true);
  });

  it.each([
    ["the page URL", { $current_url: `https://crm.example/book/${TOKEN}` }],
    ["a page URL with a code", { $current_url: "https://crm.example/book/nick/intro-k7qm2xpa9d" }],
    ["a page URL that is only a code", { $pathname: "/book/meet/k7qm2xpa9d" }],
    ["an API call with a code", { $exception_message: "GET /api/booking/k7qm2xpa9d/slots" }],
    ["the path just left", { $prev_pageview_pathname: `/booking/${TOKEN}` }],
    ["a clicked link", { $elements: [{ attr__href: `https://crm.example/book/${TOKEN}` }] }],
    ["a public API call", { $exception_message: `GET /api/booking/manage/${TOKEN}/slots` }],
    [
      "a recorded page",
      { $snapshot_data: [{ type: 4, data: { href: `https://crm.example/booking/${TOKEN}` } }] },
    ],
  ])("is true on an app page when a token is in %s", (_name, properties) => {
    expect(recordsPublicPage(event(properties), "/deals")).toBe(true);
  });

  it("is false for ordinary events", () => {
    const properties = { $current_url: "https://crm.example/deals/1", note: "see /book/ later" };
    expect(recordsPublicPage(event(properties), "/deals")).toBe(false);
    expect(recordsPublicPage(null, "/deals")).toBe(false);
  });
});
