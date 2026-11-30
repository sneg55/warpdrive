import { describe, expect, it } from "vitest";
import { xHandlesFromCustomFields } from "./personHandles";

describe("xHandlesFromCustomFields", () => {
  it("reads the handle from x.com and twitter.com profile URLs in any field", () => {
    expect(
      xHandlesFromCustomFields({
        "X URL": "https://x.com/PavelB74401622",
        profile_url: "https://twitter.com/PresenterAli",
      }),
    ).toEqual(["pavelb74401622", "presenterali"]);
  });

  it("accepts www and mobile hosts, a missing scheme, an @ and a trailing path", () => {
    expect(
      xHandlesFromCustomFields({
        a: "www.x.com/one_",
        b: "https://mobile.twitter.com/@Two/status/123",
        c: "  http://x.com/three?s=20  ",
      }),
    ).toEqual(["one_", "two", "three"]);
  });

  it("ignores lookalike domains, bare handles and non-profile paths", () => {
    expect(
      xHandlesFromCustomFields({
        wix: "https://wix.com/someone",
        netflix: "https://www.netflix.com/title",
        bare: "@someone",
        intent: "https://x.com/intent/follow?screen_name=a",
        search: "https://twitter.com/search?q=a",
        home: "https://x.com/home",
        status: "https://x.com/i/status/1",
        hashtag: "https://x.com/hashtag/crypto",
      }),
    ).toEqual([]);
  });

  it("skips non-string values and returns each handle once", () => {
    expect(
      xHandlesFromCustomFields({
        n: 5,
        o: null,
        arr: ["https://x.com/nope"],
        x: "https://x.com/Same",
        y: "https://twitter.com/same/",
      }),
    ).toEqual(["same"]);
  });

  it("returns nothing for a non-object", () => {
    expect(xHandlesFromCustomFields(null)).toEqual([]);
    expect(xHandlesFromCustomFields("https://x.com/a")).toEqual([]);
  });
});
