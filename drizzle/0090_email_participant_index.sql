CREATE OR REPLACE FUNCTION email_participant_addresses(from_email text, to_emails jsonb, cc_emails jsonb) RETURNS text[]
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $fn$
  SELECT coalesce(array_agg(DISTINCT lower(btrim(addr))), '{}'::text[])
  FROM (
    SELECT from_email AS addr
    UNION ALL
    SELECT jsonb_array_elements_text(CASE WHEN jsonb_typeof(to_emails) = 'array' THEN to_emails ELSE '[]'::jsonb END)
    UNION ALL
    SELECT jsonb_array_elements_text(CASE WHEN jsonb_typeof(cc_emails) = 'array' THEN cc_emails ELSE '[]'::jsonb END)
  ) participants
  WHERE addr IS NOT NULL AND btrim(addr) <> ''
$fn$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION person_email_addresses(emails jsonb) RETURNS text[]
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $fn$
  SELECT coalesce(array_agg(DISTINCT lower(btrim(addr))), '{}'::text[])
  FROM (
    SELECT point->>'value' AS addr
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(emails) = 'array' THEN emails ELSE '[]'::jsonb END) AS point
    WHERE jsonb_typeof(point) = 'object'
  ) addresses
  WHERE addr IS NOT NULL AND btrim(addr) <> ''
$fn$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "email_messages_participants_idx" ON "email_messages" USING gin (email_participant_addresses(("from_email")::text, "to_emails", "cc_emails"));--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "person_email_addresses_idx" ON "persons" USING gin (person_email_addresses("emails"));
