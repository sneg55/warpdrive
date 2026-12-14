import { escapeCsv } from "./csvSafe";
import { type RowErrorLike, rowErrorsText } from "./rowErrorText";

export interface ErrorReportRow {
  rowNumber: number;
  raw: Record<string, string>;
  errors: RowErrorLike[];
  warnings: RowErrorLike[];
}

export function buildErrorCsv(rows: ErrorReportRow[]): string {
  const headers: string[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    for (const k of Object.keys(r.raw)) {
      if (!seen.has(k)) {
        seen.add(k);
        headers.push(k);
      }
    }
  }
  const head = ["row", "errors", "warnings", ...headers].map(escapeCsv).join(",");
  const lines = rows.map((r) => {
    const cells = [
      String(r.rowNumber),
      rowErrorsText(r.errors),
      rowErrorsText(r.warnings),
      ...headers.map((h) => r.raw[h] ?? ""),
    ];
    return cells.map(escapeCsv).join(",");
  });
  return [head, ...lines].join("\n");
}
