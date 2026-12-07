import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { AppError } from "@/constants/errorIds";
import {
  compileContactFilter,
  ORG_COLUMN_SQL,
  ORG_FILTER_CONFIG,
  PERSON_COLUMN_SQL,
  PERSON_FILTER_CONFIG,
} from "@/features/contacts/contactFilter";
import { compileLeadFilter, LEAD_FILTER_CONFIG } from "@/features/leads/leadFilter";
import { filterToSql } from "./filterAst";

const USER = "11111111-1111-4111-8111-111111111111";
const dialect = new PgDialect();

function params(frag: SQL | null): unknown[] {
  if (frag === null) throw new Error("expected a compiled fragment");
  return dialect.sqlToQuery(frag).params;
}

const ME_EQ = {
  combinator: "and" as const,
  conditions: [{ field: "ownerId" as const, op: "eq" as const, value: "me" }],
};
const ME_NEQ = {
  combinator: "and" as const,
  conditions: [{ field: "ownerId" as const, op: "neq" as const, value: "me" }],
};

describe("current user value in compilers", () => {
  it("deals: eq and neq me bind the user id", () => {
    expect(params(filterToSql(ME_EQ, { currentUserId: USER }))).toEqual([USER]);
    expect(params(filterToSql(ME_NEQ, { currentUserId: USER }))).toContain(USER);
  });

  it("deals: me without a user id is rejected", () => {
    expect(() => filterToSql(ME_EQ)).toThrow(AppError);
  });

  it("people: eq and neq me bind the user id", () => {
    expect(
      params(compileContactFilter(ME_EQ, PERSON_FILTER_CONFIG, PERSON_COLUMN_SQL, USER)),
    ).toEqual([USER]);
    expect(
      params(compileContactFilter(ME_NEQ, PERSON_FILTER_CONFIG, PERSON_COLUMN_SQL, USER)),
    ).toContain(USER);
  });

  it("organizations: me binds the user id", () => {
    expect(params(compileContactFilter(ME_EQ, ORG_FILTER_CONFIG, ORG_COLUMN_SQL, USER))).toEqual([
      USER,
    ]);
  });

  it("contacts: me without a user id is rejected", () => {
    expect(() =>
      compileContactFilter(ME_EQ, PERSON_FILTER_CONFIG, PERSON_COLUMN_SQL, undefined),
    ).toThrow(AppError);
  });

  it("leads: eq and neq me bind the user id", () => {
    expect(params(compileLeadFilter(ME_EQ, LEAD_FILTER_CONFIG, USER))).toEqual([USER]);
    expect(params(compileLeadFilter(ME_NEQ, LEAD_FILTER_CONFIG, USER))).toContain(USER);
  });

  it("leads: me without a user id is rejected", () => {
    expect(() => compileLeadFilter(ME_EQ, LEAD_FILTER_CONFIG, undefined)).toThrow(AppError);
  });
});
