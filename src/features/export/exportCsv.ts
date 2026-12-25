import { type SQL, sql } from "drizzle-orm";
import type { ExportEntity } from "@/constants/exportEntities";
import type { Db } from "@/db/client";
import { listDefs } from "@/features/custom-fields/defsRepo";
import { resolveCustomFieldRefLabels } from "@/features/custom-fields/refLabels";
import { escapeCsv } from "@/features/import/csvSafe";
import type { PermSetUser } from "@/features/permissions/effective";
import type { VisibilityCtx } from "@/features/permissions/sql";
import { toVisibilityCtx } from "@/features/search/visibilitySql";
import type { CustomFieldDef } from "@/types/customFields";
import { organizationsSource, peopleSource } from "./contactSources";
import { customFieldText } from "./customFieldText";
import { customFieldHeaders } from "./exportHeaders";
import { dealsSource, leadsSource } from "./salesSources";
import type { ExportSource } from "./source";
import { activitiesSource, notesSource } from "./timelineSources";

const PAGE_SIZE = 500;

const SOURCES: Record<ExportEntity, (ctx: VisibilityCtx) => ExportSource> = {
  organizations: organizationsSource,
  people: peopleSource,
  leads: leadsSource,
  deals: dealsSource,
  activities: activitiesSource,
  notes: notesSource,
};

type ExportRow = {
  id: string;
  cells: (string | null)[];
  customFields: Record<string, unknown>;
};

function csvLine(cells: readonly (string | null)[]): string {
  return `${cells.map((cell) => escapeCsv(cell ?? "")).join(",")}\n`;
}

function pageQuery(source: ExportSource, after: string | null, limit: number): SQL {
  const cells = sql.join(
    source.columns.map(([, value]) => sql`(${value})::text`),
    sql`, `,
  );
  return sql`
    SELECT ${source.id} AS id, ARRAY[${cells}] AS cells,
           ${source.customFields?.values ?? sql`'{}'::jsonb`} AS "customFields"
    FROM ${source.from}
    WHERE ${source.where} ${after === null ? sql`` : sql`AND ${source.id} > ${after}::uuid`}
    ORDER BY ${source.id}
    LIMIT ${limit}`;
}

async function* csvPages(
  db: Db,
  actor: PermSetUser,
  source: ExportSource,
  defs: readonly CustomFieldDef[],
  signal: AbortSignal,
  pageSize: number,
): AsyncGenerator<string, void> {
  const columns = source.columns.map(([header]) => header);
  const names = defs.map((def) => def.name);
  yield csvLine([...columns, ...customFieldHeaders(columns, names)]);
  let after: string | null = null;
  do {
    signal.throwIfAborted();
    const { rows }: { rows: ExportRow[] } = await db.execute<ExportRow>(
      pageQuery(source, after, pageSize),
    );
    const refs = await resolveCustomFieldRefLabels(db, actor, defs, rows, signal);
    if (rows.length > 0) {
      yield rows
        .map((row) =>
          csvLine([
            ...row.cells,
            ...defs.map((def) => customFieldText(def, row.customFields[def.key], refs)),
          ]),
        )
        .join("");
    }
    after = rows.length < pageSize ? null : (rows.at(-1)?.id ?? null);
  } while (after !== null);
}

export async function exportCsvStream(
  db: Db,
  actor: PermSetUser,
  entity: ExportEntity,
  signal: AbortSignal,
  pageSize: number = PAGE_SIZE,
): Promise<ReadableStream<Uint8Array>> {
  const source = SOURCES[entity](toVisibilityCtx(actor));
  const defs =
    source.customFields === null ? [] : await listDefs(db, source.customFields.target, {}, signal);
  const pages = csvPages(db, actor, source, defs, signal, pageSize);
  const encoder = new TextEncoder();
  return new ReadableStream({
    async pull(controller) {
      const page = await pages.next();
      if (page.done === true) controller.close();
      else controller.enqueue(encoder.encode(page.value));
    },
    async cancel() {
      await pages.return();
    },
  });
}
