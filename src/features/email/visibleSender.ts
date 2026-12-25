import { type SQL, sql } from "drizzle-orm";
import type { AuthUser } from "@/features/permissions/types";
import { recordVisibility, toVisibilityCtx } from "@/features/search/visibilitySql";

export function joinVisibleSender(actor: AuthUser): SQL {
  return sql`LEFT JOIN persons p
    ON p.id = t.person_id AND p.deleted_at IS NULL
      AND ${recordVisibility(toVisibilityCtx(actor), "p")}`;
}
