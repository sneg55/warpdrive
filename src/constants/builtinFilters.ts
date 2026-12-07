export const BUILTIN_FILTER_ID_PREFIX = "builtin:";
export const BUILTIN_FILTER_GROUP_LABEL = "Default filters";

export const BUILTIN_FILTER_IDS = {
  dealMyOpen: "builtin:deal:my-open",
  dealMyNoNextActivity: "builtin:deal:my-no-next-activity",
  dealMyOverdueActivity: "builtin:deal:my-overdue-activity",
  dealMyNextActivityToday: "builtin:deal:my-next-activity-today",
  dealMyRotting: "builtin:deal:my-rotting",
  dealMyClosingThisMonth: "builtin:deal:my-closing-this-month",
  dealGoneQuiet: "builtin:deal:gone-quiet",
  dealWonThisMonth: "builtin:deal:won-this-month",
  leadMyLeads: "builtin:lead:my-leads",
  personMyPeople: "builtin:person:my-people",
  personNoEmail: "builtin:person:no-email",
  organizationMyOrganizations: "builtin:organization:my-organizations",
} as const;
