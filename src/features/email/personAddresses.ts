import { type SQL, sql } from "drizzle-orm";
import { persons } from "@/db/schema";
import { normalizeAddress } from "./participantAddresses";

export function personEmailAddressesMatch(address: string): SQL {
  return sql`person_email_addresses(${persons.emails}) @> ARRAY[${normalizeAddress(address)}]::text[]`;
}
