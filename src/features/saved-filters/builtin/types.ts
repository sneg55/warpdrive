import type { SavedFilterTargetEntity } from "../schemas";

export interface BuiltinFilter<D> {
  id: string;
  name: string;
  targetEntity: SavedFilterTargetEntity;
  definition: D;
}
