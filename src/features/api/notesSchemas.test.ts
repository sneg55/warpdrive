import { describe, expect, test } from "vitest";
import { apiNoteCreateInput, apiNoteUpdateInput, parseNoteListQuery } from "./notesSchemas";

const UUID = "b15f0e64-8d1c-4f3a-9e2b-6a7c5d4e3f21";
const UUID2 = "0c9a1e64-8d1c-4f3a-9e2b-6a7c5d4e3f22";

describe("apiNoteCreateInput", () => {
  test("a person parent maps to entityType person", () => {
    const parsed = apiNoteCreateInput.safeParse({ personId: UUID, body: "hello" });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.entityType).toBe("person");
    expect(parsed.data.entityId).toBe(UUID);
    expect(parsed.data.body).toBe("hello");
    expect(parsed.data.pinned).toBe(false);
  });

  test("each parent kind maps to its entity type", () => {
    const cases = [
      { field: "dealId", entityType: "deal" },
      { field: "orgId", entityType: "organization" },
      { field: "leadId", entityType: "lead" },
    ] as const;
    for (const c of cases) {
      const parsed = apiNoteCreateInput.safeParse({ [c.field]: UUID, body: "x" });
      expect(parsed.success).toBe(true);
      if (!parsed.success) return;
      expect(parsed.data.entityType).toBe(c.entityType);
    }
  });

  test("no parent is rejected", () => {
    const parsed = apiNoteCreateInput.safeParse({ body: "x" });
    expect(parsed.success).toBe(false);
  });

  test("two parents are rejected", () => {
    const parsed = apiNoteCreateInput.safeParse({ personId: UUID, dealId: UUID2, body: "x" });
    expect(parsed.success).toBe(false);
  });

  test("an empty body is rejected and a 50,000 character body passes", () => {
    expect(apiNoteCreateInput.safeParse({ personId: UUID, body: "" }).success).toBe(false);
    expect(apiNoteCreateInput.safeParse({ personId: UUID, body: "a".repeat(50_000) }).success).toBe(
      true,
    );
    expect(apiNoteCreateInput.safeParse({ personId: UUID, body: "a".repeat(50_001) }).success).toBe(
      false,
    );
  });

  test("pinned defaults to false when omitted and is kept when given", () => {
    const omitted = apiNoteCreateInput.safeParse({ personId: UUID, body: "x" });
    expect(omitted.success).toBe(true);
    if (!omitted.success) return;
    expect(omitted.data.pinned).toBe(false);
    const given = apiNoteCreateInput.safeParse({ personId: UUID, body: "x", pinned: true });
    expect(given.success).toBe(true);
    if (!given.success) return;
    expect(given.data.pinned).toBe(true);
  });

  test("unknown keys are rejected", () => {
    const parsed = apiNoteCreateInput.safeParse({ personId: UUID, body: "x", userId: "u" });
    expect(parsed.success).toBe(false);
  });

  test("a malformed parent uuid is rejected", () => {
    expect(apiNoteCreateInput.safeParse({ personId: "nope", body: "x" }).success).toBe(false);
  });
});

describe("apiNoteUpdateInput", () => {
  test("body and an optional pinned parse", () => {
    const parsed = apiNoteUpdateInput.safeParse({ body: "Corrected text", pinned: true });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.body).toBe("Corrected text");
    expect(parsed.data.pinned).toBe(true);
  });

  test("omitting pinned leaves it undefined", () => {
    const parsed = apiNoteUpdateInput.safeParse({ body: "x" });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.pinned).toBeUndefined();
  });

  test("a parent field is rejected so PUT cannot move a note", () => {
    expect(apiNoteUpdateInput.safeParse({ body: "x", personId: UUID }).success).toBe(false);
    expect(apiNoteUpdateInput.safeParse({ body: "x", dealId: UUID }).success).toBe(false);
    expect(apiNoteUpdateInput.safeParse({ body: "x", orgId: UUID }).success).toBe(false);
    expect(apiNoteUpdateInput.safeParse({ body: "x", leadId: UUID }).success).toBe(false);
  });

  test("an empty or too long body is rejected", () => {
    expect(apiNoteUpdateInput.safeParse({ body: "" }).success).toBe(false);
    expect(apiNoteUpdateInput.safeParse({ body: "a".repeat(50_001) }).success).toBe(false);
  });
});

describe("parseNoteListQuery", () => {
  test("one parent parses with the pagination defaults", () => {
    const params = new URLSearchParams(`personId=${UUID}`);
    const parsed = parseNoteListQuery(params);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.entityType).toBe("person");
    expect(parsed.value.entityId).toBe(UUID);
    expect(parsed.value.start).toBe(0);
    expect(parsed.value.limit).toBe(100);
  });

  test("no parent fails", () => {
    expect(parseNoteListQuery(new URLSearchParams("")).ok).toBe(false);
  });

  test("two parents fail", () => {
    const params = new URLSearchParams(`personId=${UUID}&dealId=${UUID2}`);
    expect(parseNoteListQuery(params).ok).toBe(false);
  });

  test("start and limit are parsed and bounded", () => {
    const good = parseNoteListQuery(new URLSearchParams(`leadId=${UUID}&start=25&limit=10`));
    expect(good.ok).toBe(true);
    if (!good.ok) return;
    expect(good.value.start).toBe(25);
    expect(good.value.limit).toBe(10);

    expect(parseNoteListQuery(new URLSearchParams(`leadId=${UUID}&start=-1`)).ok).toBe(false);
    expect(parseNoteListQuery(new URLSearchParams(`leadId=${UUID}&limit=0`)).ok).toBe(false);
    expect(parseNoteListQuery(new URLSearchParams(`leadId=${UUID}&limit=501`)).ok).toBe(false);
    expect(parseNoteListQuery(new URLSearchParams(`leadId=${UUID}&start=abc`)).ok).toBe(false);
    expect(parseNoteListQuery(new URLSearchParams(`leadId=${UUID}&limit=500`)).ok).toBe(true);
  });

  test("a malformed parent uuid fails", () => {
    expect(parseNoteListQuery(new URLSearchParams("personId=nope")).ok).toBe(false);
  });
});
