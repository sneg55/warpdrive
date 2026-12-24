import { escapeCsv } from "@/features/import/csvSafe";
import { formatCurrency } from "@/lib/formatCurrency";
import { zonedYmd } from "@/lib/zonedDay";
import type { LeadRow } from "../leadRepo";
import { LEAD_COLUMNS, type LeadColumn } from "./columns";

export function columnsFromKeys(keys: readonly string[]): LeadColumn[] {
  return keys.flatMap((k) => {
    const c = LEAD_COLUMNS.find((x) => x.key === k);
    return c ? [c] : [];
  });
}

function isoDate(d: Date | string | null, zone: string): string {
  if (d === null) return "";
  return zonedYmd(new Date(d), zone);
}

function cellValue(key: string, row: LeadRow, currency: string, zone: string): string {
  switch (key) {
    case "title":
      return row.title;
    case "nextActivity":
      return isoDate(row.nextActivityAt, zone);
    case "labels":
      return row.labels.join(", ");
    case "sourceOrigin":
      return row.sourceOrigin.replace(/_/g, " ");
    case "value":
      return row.value !== null ? formatCurrency(row.value, currency) : "";
    case "createdAt":
      return isoDate(row.createdAt, zone);
    case "owner":
      return row.ownerName ?? "";
    default:
      return "";
  }
}

export function leadRowsToCsv(
  rows: LeadRow[],
  columns: LeadColumn[],
  currency: string,
  zone: string,
): string {
  const header = columns.map((c) => escapeCsv(c.header)).join(",");
  const lines = rows.map((row) =>
    columns.map((c) => escapeCsv(cellValue(c.key, row, currency, zone))).join(","),
  );
  return [header, ...lines].join("\n");
}
