import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import type { DedupMode } from "@/constants/importStatus";
import {
  importRows,
  labels as labelCatalog,
  organizations,
  orgLabels,
  personLabels,
  persons,
} from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { LABEL_NAME_MAX } from "@/features/labels/labelsSchema";
import type { MappedRow } from "@/types/import";
import { commitRow } from "./commit";
import type { RowError } from "./commitHelpers";
import { parseCsv } from "./csvParse";
import { eligibleFields } from "./eligibleFields";
import { applyMapping, validateMappedRow } from "./mapRow";
import { adminActorFor, seedBatchWithRows, type TestDb } from "./pipedriveImport.testHelpers";
import { normalizeMapping } from "./schemas";
import { suggestColumns } from "./suggestColumns";

const signal = new AbortController().signal;

const EMAIL = "jane@labels.test";

async function commitOne(
  db: TestDb,
  userId: string,
  target: "person" | "organization",
  row: MappedRow,
  dedupMode: DedupMode,
): Promise<string> {
  const { rowIds } = await seedBatchWithRows(db, userId, {
    source: "pipedrive",
    target,
    rows: [row],
    dedupMode,
  });
  const rowId = rowIds[0] ?? "";
  const r = await commitRow(db, adminActorFor(userId), rowId, target, dedupMode, signal);
  expect(r.ok).toBe(true);
  return rowId;
}

it("imports a Pipedrive person with labels into the column, the joins and the catalog", async () => {
  await withTestDb(async (db) => {
    const user = await seedUser(db);
    const rowId = await commitOne(
      db,
      user.id,
      "person",
      {
        primary: {
          name: "Label Jane",
          pipedriveId: "p1",
          emails: [{ label: "work", value: EMAIL, primary: true }],
          phones: [],
          orgId: null,
          customFields: {},
          labels: ["hot", "priority"],
        },
      },
      "skip",
    );
    expect((await rowStatus(db, rowId)) ?? "").toBe("imported");

    const [person] = await db.select().from(persons).where(eq(persons.primaryEmail, EMAIL));
    expect(person?.labels).toEqual(["hot", "priority"]);
    const joins = await db
      .select()
      .from(personLabels)
      .where(eq(personLabels.personId, person?.id ?? ""));
    expect(joins).toHaveLength(2);
    const catalog = await db.select().from(labelCatalog).where(eq(labelCatalog.target, "person"));
    const adopted = catalog.filter((l) => l.name === "priority");
    expect(adopted).toHaveLength(1);
    expect(adopted[0]?.color).toBe("gray");
    expect(catalog.filter((l) => l.name.toLowerCase() === "hot")).toHaveLength(1);
    expect(catalog.find((l) => l.name.toLowerCase() === "hot")?.color).toBe("red");
  });
});

it("imports a Pipedrive organization with labels into the column, the joins and the catalog", async () => {
  await withTestDb(async (db) => {
    const user = await seedUser(db);
    const rowId = await commitOne(
      db,
      user.id,
      "organization",
      {
        primary: {
          name: "Label Org",
          pipedriveId: "o1",
          customFields: {},
          labels: ["label1", "label2"],
        },
      },
      "skip",
    );
    expect((await rowStatus(db, rowId)) ?? "").toBe("imported");

    const [org] = await db.select().from(organizations).where(eq(organizations.name, "Label Org"));
    expect(org?.labels).toEqual(["label1", "label2"]);
    const joins = await db
      .select()
      .from(orgLabels)
      .where(eq(orgLabels.orgId, org?.id ?? ""));
    expect(joins).toHaveLength(2);
    const catalog = await db
      .select()
      .from(labelCatalog)
      .where(eq(labelCatalog.target, "organization"));
    const adopted = catalog.filter((l) => l.name === "label1" || l.name === "label2");
    expect(adopted.map((l) => l.name).sort()).toEqual(["label1", "label2"]);
    expect(adopted.every((l) => l.color === "gray")).toBe(true);
  });
});

it("replaces the label set of a matched person and leaves it untouched when the row has none", async () => {
  await withTestDb(async (db) => {
    const user = await seedUser(db);
    const personRow = (labels?: string[]): MappedRow => ({
      primary: {
        name: "Jane Label",
        emails: [{ label: "work", value: EMAIL, primary: true }],
        phones: [],
        orgId: null,
        customFields: {},
        ...(labels === undefined ? {} : { labels }),
      },
    });

    await commitOne(db, user.id, "person", personRow(["alpha", "beta"]), "skip");
    await commitOne(db, user.id, "person", personRow(["gamma"]), "update");
    const afterReplace = await labelsOf(db, EMAIL);
    expect(afterReplace).toEqual(["gamma"]);

    await commitOne(db, user.id, "person", personRow(), "update");
    const afterBlank = await labelsOf(db, EMAIL);
    expect(afterBlank).toEqual(["gamma"]);
  });
});

it("labels the side-created organization of a person import and never overwrites a matched one", async () => {
  await withTestDb(async (db) => {
    const user = await seedUser(db);
    await commitOne(
      db,
      user.id,
      "person",
      {
        primary: {
          name: "Side Jane",
          pipedriveId: "p1",
          emails: [],
          phones: [],
          orgId: null,
          customFields: {},
        },
        organization: { name: "Side Org", pipedriveId: "o1", labels: ["side"] },
      },
      "skip",
    );
    const [created] = await db
      .select()
      .from(organizations)
      .where(eq(organizations.name, "Side Org"));
    expect(created?.labels).toEqual(["side"]);
    const joins = await db
      .select()
      .from(orgLabels)
      .where(eq(orgLabels.orgId, created?.id ?? ""));
    expect(joins).toHaveLength(1);

    await commitOne(
      db,
      user.id,
      "person",
      {
        primary: {
          name: "Other Jane",
          pipedriveId: "p2",
          emails: [],
          phones: [],
          orgId: null,
          customFields: {},
        },
        organization: { name: "Side Org", labels: ["other"] },
      },
      "skip",
    );
    const orgs = await db.select().from(organizations).where(eq(organizations.name, "Side Org"));
    expect(orgs).toHaveLength(1);
    expect(orgs[0]?.labels).toEqual(["side"]);
  });
});

it("rejects a label name over the catalog limit as an invalid row on the labels field", async () => {
  await withTestDb(async (db) => {
    const user = await seedUser(db);
    const rowId = await commitOne(
      db,
      user.id,
      "person",
      {
        primary: {
          name: "Long Label Jane",
          pipedriveId: "p1",
          emails: [],
          phones: [],
          orgId: null,
          customFields: {},
          labels: ["x".repeat(LABEL_NAME_MAX + 1)],
        },
      },
      "skip",
    );
    expect((await rowStatus(db, rowId)) ?? "").toBe("invalid");
    const errors = await rowErrors(db, rowId);
    expect(errors.some((e) => e.field.startsWith("labels"))).toBe(true);
  });
});

async function rowStatus(db: TestDb, rowId: string): Promise<string | undefined> {
  const [row] = await db
    .select({ status: importRows.status })
    .from(importRows)
    .where(eq(importRows.id, rowId));
  return row?.status;
}

async function rowErrors(db: TestDb, rowId: string): Promise<RowError[]> {
  const [row] = await db
    .select({ errors: importRows.errors })
    .from(importRows)
    .where(eq(importRows.id, rowId));
  return (row?.errors as RowError[] | null) ?? [];
}

async function labelsOf(db: TestDb, email: string): Promise<string[] | undefined> {
  const [person] = await db.select().from(persons).where(eq(persons.primaryEmail, email));
  return person?.labels;
}

const ORG_EXPORT_HEADERS =
  '"ID","Name","Label","Owner","People","Open deals","Organization created","Update time","Visible to","Next activity date","Last activity date","Won deals","Lost deals","Closed deals","Total activities","Done activities","Activities to do","Email messages count","Profile picture","Address","Latitude of Address","Longitude of Address","Apartment/suite no of Address","House number of Address","Street/road name of Address","District/sublocality of Address","City/town/village/locality of Address","State/county of Address","Region of Address","Country of Address","ZIP/Postal code of Address","Full/combined address of Address","Labels","Website","LinkedIn profile","Industry","Annual revenue","Number of employees"';

const ORG_EXPORT_ROWS = [
  ["1", "ACME Inc.", "label1", "label1, label2"],
  ["2", "The Spice Co.", "label2", "label2"],
] as const;

function orgExportCsv(): string {
  const cell = (value: string): string => `"${value.replace(/"/g, '""')}"`;
  const lines = ORG_EXPORT_ROWS.map(([id, name, label, labels]) => {
    const cells = new Map<string, string>([
      ["ID", id],
      ["Name", name],
      ["Label", label],
      ["Owner", "Paolo"],
      ["Labels", labels],
    ]);
    const headers = ORG_EXPORT_HEADERS.split(",").map((h) => h.replace(/"/g, ""));
    return headers.map((h) => cell(cells.get(h) ?? "")).join(",");
  });
  return [ORG_EXPORT_HEADERS, ...lines].join("\n");
}

it("imports the two-row Pipedrive organization export, giving ACME both label1 and label2", async () => {
  await withTestDb(async (db) => {
    const user = await seedUser(db);
    const parsed = parseCsv(orgExportCsv());
    expect(parsed.rows).toHaveLength(2);

    const mapping = normalizeMapping(
      {
        dedupMode: "skip",
        columns: suggestColumns(
          parsed.headers,
          "organization",
          "pipedrive",
          eligibleFields("organization", "pipedrive"),
        ),
      },
      "organization",
    );
    expect(mapping.columns.Label).toMatchObject({ field: "" });
    expect(mapping.columns.Labels).toMatchObject({ entity: "organization", field: "labels" });

    const mapped: MappedRow[] = parsed.rows.map((raw) => {
      const row = applyMapping(raw, mapping, "organization", parsed.headers);
      const validated = validateMappedRow("organization", row, [], "pipedrive");
      if (validated.ok === false)
        throw new Error(`row invalid: ${JSON.stringify(validated.errors)}`);
      return validated.value;
    });

    const { rowIds } = await seedBatchWithRows(db, user.id, {
      source: "pipedrive",
      target: "organization",
      rows: mapped,
      dedupMode: "skip",
    });
    for (const rowId of rowIds) {
      const r = await commitRow(db, adminActorFor(user.id), rowId, "organization", "skip", signal);
      expect(r.ok && r.value.status).toBe("imported");
    }

    const [acme] = await db.select().from(organizations).where(eq(organizations.name, "ACME Inc."));
    const [spice] = await db
      .select()
      .from(organizations)
      .where(eq(organizations.name, "The Spice Co."));
    expect(acme?.labels).toEqual(["label1", "label2"]);
    expect(spice?.labels).toEqual(["label2"]);
    const acmeJoins = await db
      .select()
      .from(orgLabels)
      .where(eq(orgLabels.orgId, acme?.id ?? ""));
    expect(acmeJoins).toHaveLength(2);
  });
});
