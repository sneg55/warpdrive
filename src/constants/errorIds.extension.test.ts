import { describe, expect, expectTypeOf, it, vi } from "vitest";
import type { extensionErrorIds } from "@/extensions/shared/errorIds";

vi.mock("@/extensions/shared/errorIds", () => ({
  extensionErrorIds: { PARCEL_LOST: "E_EXT_PARCEL_001", DEAL_NOT_FOUND: "E_EXT_PARCEL_002" },
}));

import { AppError, ERROR_IDS, type ErrorId, isErrorId } from "./errorIds";

type ExtensionIds = typeof extensionErrorIds;
type CoreIds = Omit<typeof ERROR_IDS, keyof ExtensionIds>;

describe("extension error ids", () => {
  it("are registered next to the core ones and cannot replace one", () => {
    expect(Reflect.get(ERROR_IDS, "PARCEL_LOST")).toBe("E_EXT_PARCEL_001");
    expect(ERROR_IDS.DEAL_NOT_FOUND).toBe("E_DEAL_001");
    expect(isErrorId("E_EXT_PARCEL_001")).toBe(true);
    expect(isErrorId("E_EXT_PARCEL_002")).toBe(false);
  });

  it("leave ErrorId a union of literals, so an unregistered id is a type error", () => {
    expectTypeOf<string>().not.toExtend<ErrorId>();
    expectTypeOf<Extract<"E_DEAL_999", ErrorId>>().toBeNever();
    // @ts-expect-error an unregistered id is refused
    expect(new AppError("E_DEAL_999", "x").id).toBe("E_DEAL_999");
  });

  it("own the E_EXT_ prefix, which no core id may use", () => {
    expectTypeOf<Extract<CoreIds[keyof CoreIds], `E_EXT_${string}`>>().toBeNever();
    expectTypeOf<Pick<typeof ERROR_IDS, keyof ExtensionIds>>().toEqualTypeOf<
      Pick<ExtensionIds, keyof ExtensionIds>
    >();
  });
});
