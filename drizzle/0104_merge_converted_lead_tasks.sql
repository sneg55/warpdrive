WITH matches AS (
  SELECT
    original."id" AS original_id,
    copy."id" AS copy_id,
    d."id" AS deal_id,
    copy."done" AS copy_done,
    original."done" = false
      AND original."deleted_at" IS NULL
      AND original."updated_at" <= d."created_at"
      AND copy."deleted_at" IS NULL
      AND (copy."done" OR copy."updated_at" <= d."created_at") AS untouched,
    count(*) OVER (PARTITION BY original."id") AS copies,
    count(*) OVER (PARTITION BY copy."id") AS originals
  FROM "leads" AS l
  JOIN "deals" AS d ON d."id" = l."converted_deal_id" AND d."deleted_at" IS NULL
  JOIN "activities" AS original ON original."lead_id" = l."id"
  JOIN "activities" AS copy ON copy."deal_id" = d."id"
    AND copy."owner_id" = original."owner_id"
    AND copy."type_id" = original."type_id"
    AND copy."subject" = original."subject"
    AND copy."created_at" = date_trunc('milliseconds', original."created_at")
),
pairs AS (
  SELECT m.original_id, m.copy_id, m.deal_id, m.copy_done
  FROM matches AS m
  CROSS JOIN LATERAL (
    SELECT CASE WHEN m.copy_done THEN m.original_id ELSE m.copy_id END AS id
  ) AS dropped
  WHERE m.untouched AND m.copies = 1 AND m.originals = 1
    AND NOT EXISTS (
      SELECT 1 FROM "files" AS f WHERE f."entity_type" = 'activity' AND f."entity_id" = dropped.id
    )
    AND NOT EXISTS (
      SELECT 1 FROM "import_external_ids" AS i
      WHERE i."entity" = 'activity' AND i."local_id" = dropped.id
    )
    AND ARRAY(
      SELECT p."user_id"::text || coalesce(p."role", '')
      FROM "activity_participants" AS p WHERE p."activity_id" = m.original_id ORDER BY 1
    ) = ARRAY(
      SELECT p."user_id"::text || coalesce(p."role", '')
      FROM "activity_participants" AS p WHERE p."activity_id" = m.copy_id ORDER BY 1
    )
    AND ARRAY(
      SELECT g."person_id" FROM "activity_guests" AS g WHERE g."activity_id" = m.original_id ORDER BY 1
    ) = ARRAY(
      SELECT g."person_id" FROM "activity_guests" AS g WHERE g."activity_id" = m.copy_id ORDER BY 1
    )
),
moved_originals AS (
  UPDATE "activities" AS a
  SET "lead_id" = NULL, "deal_id" = pairs.deal_id, "updated_at" = now()
  FROM pairs
  WHERE a."id" = pairs.original_id AND NOT pairs.copy_done
)
UPDATE "activities" AS a
SET "deleted_at" = now(), "updated_at" = now()
FROM pairs
WHERE a."id" = CASE WHEN pairs.copy_done THEN pairs.original_id ELSE pairs.copy_id END;
