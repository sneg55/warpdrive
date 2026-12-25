import { describe, expect, test } from "vitest";
import type { SchedulingBooking } from "@/db/schema/scheduling";
import { ok } from "@/types/result";
import type { answerPublic } from "./publicHttp";

type Handled = Awaited<ReturnType<Parameters<typeof answerPublic>[1]>>;

describe("a public success body", () => {
  test("cannot be a raw booking row", () => {
    const raw = (booking: SchedulingBooking): Handled => {
      // @ts-expect-error a raw row is not a public shape
      const handled: Handled = ok({ booking });
      return handled;
    };
    expect(raw).toBeTypeOf("function");
  });
});
