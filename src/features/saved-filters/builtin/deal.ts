import { BUILTIN_FILTER_IDS as ID } from "@/constants/builtinFilters";
import { CURRENT_USER_FILTER_VALUE as ME } from "@/constants/currentUser";
import type { FilterDefinition } from "../schemas";
import type { BuiltinFilter } from "./types";

type Condition = FilterDefinition["conditions"][number];

const MINE: Condition = { field: "ownerId", op: "eq", value: ME };
const OPEN: Condition = { field: "status", op: "eq", value: "open" };

function deal(
  id: string,
  name: string,
  definition: Omit<FilterDefinition, "combinator">,
): BuiltinFilter<FilterDefinition> {
  return { id, name, targetEntity: "deal", definition: { combinator: "and", ...definition } };
}

export const DEAL_BUILTIN_FILTERS: Array<BuiltinFilter<FilterDefinition>> = [
  deal(ID.dealMyOpen, "My open deals", { conditions: [MINE, OPEN] }),
  deal(ID.dealMyNoNextActivity, "My deals without a next activity", {
    conditions: [MINE, OPEN, { field: "nextActivityAt", op: "isEmpty" }],
  }),
  deal(ID.dealMyOverdueActivity, "My deals with overdue activities", {
    conditions: [MINE, OPEN, { field: "nextActivityAt", op: "lt", value: "today" }],
  }),
  deal(ID.dealMyNextActivityToday, "My deals with next activity today", {
    conditions: [MINE, OPEN, { field: "nextActivityAt", op: "eq", value: "today" }],
  }),
  deal(ID.dealMyRotting, "My rotting deals", { conditions: [MINE], rotting: true }),
  deal(ID.dealMyClosingThisMonth, "My deals closing this month", {
    conditions: [MINE, OPEN, { field: "expectedCloseDate", op: "eq", value: "this_month" }],
  }),
  deal(ID.dealGoneQuiet, "Deals gone quiet (30 days)", {
    conditions: [OPEN, { field: "lastActivityAt", op: "lt", value: "last_30_days" }],
  }),
  deal(ID.dealWonThisMonth, "Won this month", {
    conditions: [
      { field: "status", op: "eq", value: "won" },
      { field: "wonTime", op: "eq", value: "this_month" },
    ],
  }),
];
