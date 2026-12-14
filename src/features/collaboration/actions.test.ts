import { expect, it, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";

vi.mock("@/features/identity/actions/shared", () => ({
  guardCsrf: () => Promise.resolve({ ok: false as const }),
}));

import { deleteNoteAction, updateNoteAction } from "./actions";

it("updateNoteAction rejects a bad CSRF token", async () => {
  const r = await updateNoteAction({ noteId: "n1", body: "x" }, null);
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.error.id).toBe(ERROR_IDS.AUTH_CSRF);
});

it("deleteNoteAction rejects a bad CSRF token", async () => {
  const r = await deleteNoteAction({ noteId: "n1" }, null);
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.error.id).toBe(ERROR_IDS.AUTH_CSRF);
});
