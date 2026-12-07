import type { Db } from "@/db/client";
import type { savedFilters } from "@/db/schema/savedFilters";
import { getPreferences } from "@/features/identity/preferencesRepo";
import { builtinFiltersFor } from "./builtin";
import { listSavedFilters } from "./savedFilterActions";
import type { SavedFilterTargetEntity } from "./schemas";

type SavedFilterRow = typeof savedFilters.$inferSelect;

export type SavedRowListItem<D> = Omit<SavedFilterRow, "definition"> & {
  builtin: false;
  isOwn: boolean;
  definition: D;
};

export interface BuiltinListItem<D> {
  id: string;
  name: string;
  targetEntity: SavedFilterTargetEntity;
  definition: D;
  builtin: true;
  favorite: boolean;
  isOwn: false;
  isShared: false;
}

export type SavedFilterListItem<D> = SavedRowListItem<D> | BuiltinListItem<D>;

interface SavedFilterListCtx {
  db: Db;
  actor: { id: string; type: string; flags: Iterable<string> };
}

export async function listSavedFilterViews<D>(
  ctx: SavedFilterListCtx,
  targetEntity: SavedFilterTargetEntity,
  parse: (raw: unknown) => D,
): Promise<Array<SavedFilterListItem<D>>> {
  const flags: Record<string, boolean> = {};
  for (const f of ctx.actor.flags) flags[f] = true;
  const signal = AbortSignal.timeout(10_000);
  const [rows, prefs] = await Promise.all([
    listSavedFilters(
      ctx.db,
      { userId: ctx.actor.id, isAdmin: ctx.actor.type === "admin", flags },
      targetEntity,
      signal,
    ),
    getPreferences(ctx.db, ctx.actor.id, signal),
  ]);
  const starred = new Set(prefs.ui.favoriteBuiltinFilters ?? []);
  const builtins = builtinFiltersFor(targetEntity).map(
    (f): BuiltinListItem<D> => ({
      id: f.id,
      name: f.name,
      targetEntity,
      definition: parse(f.definition),
      builtin: true,
      favorite: starred.has(f.id),
      isOwn: false,
      isShared: false,
    }),
  );
  const saved = rows.map(
    (r): SavedRowListItem<D> => ({
      ...r,
      builtin: false,
      isOwn: r.ownerId === ctx.actor.id,
      definition: parse(r.definition),
    }),
  );
  return [...builtins, ...saved];
}
