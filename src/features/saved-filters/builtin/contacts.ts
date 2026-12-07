import { BUILTIN_FILTER_IDS as ID } from "@/constants/builtinFilters";
import { CURRENT_USER_FILTER_VALUE as ME } from "@/constants/currentUser";
import type { SavedViewDefinition } from "../savedView";
import type { SavedFilterTargetEntity } from "../schemas";
import type { BuiltinFilter } from "./types";

const MINE: SavedViewDefinition = {
  combinator: "and",
  conditions: [{ field: "ownerId", op: "eq", value: ME }],
};

function view(
  id: string,
  name: string,
  targetEntity: SavedFilterTargetEntity,
  definition: SavedViewDefinition,
): BuiltinFilter<SavedViewDefinition> {
  return { id, name, targetEntity, definition };
}

export const LEAD_BUILTIN_FILTERS = [view(ID.leadMyLeads, "My leads", "lead", MINE)];

export const PERSON_BUILTIN_FILTERS = [
  view(ID.personMyPeople, "My people", "person", MINE),
  view(ID.personNoEmail, "People without an email", "person", {
    combinator: "and",
    conditions: [{ field: "primaryEmail", op: "isEmpty" }],
  }),
];

export const ORGANIZATION_BUILTIN_FILTERS = [
  view(ID.organizationMyOrganizations, "My organizations", "organization", MINE),
];
