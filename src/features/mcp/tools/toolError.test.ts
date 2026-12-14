import { TRPCError } from "@trpc/server";
import { describe, expect, it } from "vitest";
import { flagDenied } from "@/features/permissions/denial";
import { toolError } from "./types";

const BODY =
  "Your permission set doesn't allow editing deals owned by other people (deal.edit_any). Check with your organization admin, who can change your permission set.";

function textOf(r: ReturnType<typeof toolError>): string {
  const first = r.content[0];
  return first?.type === "text" ? first.text : "";
}

describe("toolError with a permission denial", () => {
  it("adds the plain-words explanation to a direct denial", () => {
    expect(textOf(toolError(flagDenied("deal.edit_any")))).toContain(BODY);
  });

  it("adds it to a denial wrapped as a tRPC cause", () => {
    const wrapped = new TRPCError({
      code: "FORBIDDEN",
      message: "E_PERM_001",
      cause: flagDenied("deal.edit_any"),
    });
    expect(textOf(toolError(wrapped))).toContain(BODY);
  });
});
