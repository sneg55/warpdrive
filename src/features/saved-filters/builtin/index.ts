import { BUILTIN_FILTER_ID_PREFIX } from "@/constants/builtinFilters";
import type { SavedViewDefinition } from "../savedView";
import type { FilterDefinition, SavedFilterTargetEntity } from "../schemas";
import {
  LEAD_BUILTIN_FILTERS,
  ORGANIZATION_BUILTIN_FILTERS,
  PERSON_BUILTIN_FILTERS,
} from "./contacts";
import { DEAL_BUILTIN_FILTERS } from "./deal";
import type { BuiltinFilter } from "./types";

export type AnyBuiltinFilter = BuiltinFilter<FilterDefinition | SavedViewDefinition>;

export const BUILTIN_FILTERS: AnyBuiltinFilter[] = [
  ...DEAL_BUILTIN_FILTERS,
  ...LEAD_BUILTIN_FILTERS,
  ...PERSON_BUILTIN_FILTERS,
  ...ORGANIZATION_BUILTIN_FILTERS,
];

export function builtinFiltersFor(targetEntity: SavedFilterTargetEntity): AnyBuiltinFilter[] {
  return BUILTIN_FILTERS.filter((f) => f.targetEntity === targetEntity);
}

export function isBuiltinFilterId(id: string): boolean {
  return id.startsWith(BUILTIN_FILTER_ID_PREFIX);
}

export function findBuiltinFilter(id: string): AnyBuiltinFilter | undefined {
  return BUILTIN_FILTERS.find((f) => f.id === id);
}
