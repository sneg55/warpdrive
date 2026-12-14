import { inject } from "vitest";
import type { SmtpTestConnection } from "../../../../vitest.globalSetup";

export function getSmtpTest(): SmtpTestConnection | null {
  const test = inject("smtpTest");
  return test === undefined ? null : test;
}
