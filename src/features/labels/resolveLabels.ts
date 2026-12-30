import type { LabelColor } from "@/constants/labelColors";
import { LABEL_COLOR_CLASSES } from "@/constants/labelColors";

export interface ResolvedLabel {
  name: string;
  classes: string;
}

type CatalogEntry = { name: string; color: LabelColor };

export type LabelColorIndex = Map<string, LabelColor>;

export function buildLabelColorIndex(catalog: CatalogEntry[]): LabelColorIndex {
  const byName = new Map<string, LabelColor>();
  for (const entry of catalog) {
    byName.set(entry.name.toLowerCase(), entry.color);
  }
  return byName;
}

export function resolveLabel(name: string, color: LabelColor | undefined): ResolvedLabel {
  return { name, classes: LABEL_COLOR_CLASSES[color ?? "gray"] };
}

export function resolveLabelChipsWith(index: LabelColorIndex, applied: string[]): ResolvedLabel[] {
  return applied.map((name) => resolveLabel(name, index.get(name.toLowerCase())));
}

export function resolveLabelChips(catalog: CatalogEntry[], applied: string[]): ResolvedLabel[] {
  return resolveLabelChipsWith(buildLabelColorIndex(catalog), applied);
}
