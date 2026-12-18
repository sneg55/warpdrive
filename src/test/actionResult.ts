export type MockActionResult<V = undefined> =
  | { ok: true; value: V }
  | { ok: false; error: ClientError };

import type { ClientError } from "@/types/actionResult";

export type MockVoidActionResult = { ok: true } | { ok: false; error: ClientError };
