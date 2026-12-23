import { describe, expect, it } from "vitest";
import { mergeAddress } from "./mergeAddress";

const STORED = { street: "Main St", city: "Boston", region: "MA", lat: 42.3, lng: -71 };

describe("mergeAddress", () => {
  it("keeps the parts that were not sent", () => {
    expect(mergeAddress({ street: "Main St", city: "Boston" }, { city: "Salem" })).toEqual({
      street: "Main St",
      city: "Salem",
    });
  });

  it("drops the stored coordinates when a part changes, since they point at the old place", () => {
    expect(mergeAddress(STORED, { city: "Salem" })).toEqual({
      street: "Main St",
      city: "Salem",
      region: "MA",
    });
  });

  it("keeps the stored coordinates when the parts sent are the same", () => {
    expect(mergeAddress(STORED, { city: "Boston" })).toEqual(STORED);
  });

  it("uses the coordinates sent with the change", () => {
    expect(mergeAddress(STORED, { city: "Salem", lat: 42.5, lng: -70.9 })).toEqual({
      ...STORED,
      city: "Salem",
      lat: 42.5,
      lng: -70.9,
    });
  });

  it("uses the sent address when none is stored", () => {
    expect(mergeAddress(null, { city: "Salem" })).toEqual({ city: "Salem" });
  });
});
