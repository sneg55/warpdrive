import { describe, expect, it } from "vitest";
import { activityCreateInput, activityUpdateInput } from "./schemas";
import { newVideoCallLink, normalizeVideoCallUrl } from "./videoCallUrl";

const ID = "11111111-1111-4111-8111-111111111111";

describe("normalizeVideoCallUrl", () => {
  it("keeps an http or https link", () => {
    expect(normalizeVideoCallUrl(" https://meet.example.com/abc ")).toBe(
      "https://meet.example.com/abc",
    );
    expect(normalizeVideoCallUrl("http://meet.internal/abc")).toBe("http://meet.internal/abc");
  });

  it("adds https to a link pasted without a scheme", () => {
    expect(normalizeVideoCallUrl("meet.example.com/abc-defg")).toBe(
      "https://meet.example.com/abc-defg",
    );
  });

  it("completes a link whose query holds another address", () => {
    expect(normalizeVideoCallUrl("meet.example.com/abc?next=https://y.example.com")).toBe(
      "https://meet.example.com/abc?next=https://y.example.com",
    );
    expect(normalizeVideoCallUrl("meet.example.com:8443/abc")).toBe(
      "https://meet.example.com:8443/abc",
    );
  });

  it("refuses text that would only become a dead link", () => {
    for (const raw of ["asdf", "mailto:ann@example.com", "ann@example.com"]) {
      expect(normalizeVideoCallUrl(raw)).toBeNull();
    }
  });

  it("refuses text and schemes a browser could run", () => {
    for (const raw of ["", "not a link", "javascript:alert(1)", "javascript://x%0aalert(1)"]) {
      expect(normalizeVideoCallUrl(raw)).toBeNull();
    }
  });
});

describe("newVideoCallLink", () => {
  it("adds a unique room under the configured base, with or without a trailing slash", () => {
    const a = newVideoCallLink("https://meet.example.com/crm/");
    const b = newVideoCallLink("https://meet.example.com/crm");
    expect(a).toMatch(/^https:\/\/meet\.example\.com\/crm\/[0-9a-f-]{36}$/);
    expect(b).toMatch(/^https:\/\/meet\.example\.com\/crm\/[0-9a-f-]{36}$/);
    expect(a).not.toBe(b);
  });
});

describe("activity input videoCallUrl", () => {
  const accepts = (videoCallUrl: string) => [
    activityCreateInput.safeParse({ typeId: ID, subject: "x", videoCallUrl }).success,
    activityUpdateInput.safeParse({ id: ID, videoCallUrl }).success,
  ];

  it("accepts http and https", () => {
    expect(accepts("https://meet.example.com/abc")).toEqual([true, true]);
    expect(accepts("http://meet.internal/abc")).toEqual([true, true]);
  });

  it("refuses every other scheme", () => {
    expect(accepts("javascript:alert(1)")).toEqual([false, false]);
    expect(accepts("data:text/html,x")).toEqual([false, false]);
  });
});
