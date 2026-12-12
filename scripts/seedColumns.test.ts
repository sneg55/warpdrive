import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const SCRIPTS = fileURLToPath(new URL("./", import.meta.url));
const LEGACY =
  /\b(gmail_thread_id|gmail_message_id|gmail_attachment_id|uq_thread_acct_gmail|uq_msg_acct_gmail)\b/g;

it("seeds use the provider-neutral names from migration 0090", () => {
  const offenders = readdirSync(SCRIPTS)
    .filter((name) => name.startsWith("seed-") && name.endsWith(".ts") && !name.includes(".test."))
    .flatMap((name) => {
      const source = readFileSync(`${SCRIPTS}${name}`, "utf8");
      return [...source.matchAll(LEGACY)].map((match) => `${name}: ${match[0]}`);
    });
  expect(offenders).toEqual([]);
});
