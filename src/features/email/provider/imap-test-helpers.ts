import { inject } from "vitest";
import type { ImapTestConnection } from "../../../../vitest.globalSetup";

export function getImapTest(): ImapTestConnection | null {
  const test = inject("imapTest");
  return test === undefined ? null : test;
}
