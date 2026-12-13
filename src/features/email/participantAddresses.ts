import { type SQL, sql } from "drizzle-orm";

export function normalizeAddress(raw: string): string {
  return raw.trim().toLowerCase();
}

export function participantAddressesMatch(addresses: readonly string[]): SQL {
  const normalized = [...new Set(addresses.map(normalizeAddress))];
  return sql`email_participant_addresses(m.from_email::text, m.to_emails, m.cc_emails) && ${sql.param(normalized)}::text[]`;
}
