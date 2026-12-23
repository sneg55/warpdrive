import type { ImportSource } from "@/constants/importSources";
import type { CustomFieldDef } from "@/types/customFields";
import type { EligibleField } from "./eligibleFields";
import { type MappableEntity, primaryEntityOf, qualifiedFieldLabel } from "./importFields";
import { PIPEDRIVE_HEADER_PREFIX_ENTITIES, PIPEDRIVE_SYNONYMS } from "./pipedriveSynonyms";
import type { ColumnChoice, ImportTarget } from "./wizardState";

const PERSON_HEADER_ALIASES: ReadonlyMap<string, string> = new Map([
  ["email", "emails.work"],
  ["e-mail", "emails.work"],
  ["email address", "emails.work"],
  ["e-mail address", "emails.work"],
  ["phone", "phones.work"],
  ["phone number", "phones.work"],
]);

const PREFIX_PATTERN = /^([a-z]+)\s*-\s*(.+)$/;

function normalize(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

interface ParsedHeader {
  text: string;
  prefix: MappableEntity | null | undefined;
}

function parseHeader(header: string, source: ImportSource): ParsedHeader {
  const text = normalize(header);
  if (source !== "pipedrive") return { text, prefix: undefined };
  const match = PREFIX_PATTERN.exec(text);
  const entity = match?.[1];
  if (match === null || entity === undefined || !(entity in PIPEDRIVE_HEADER_PREFIX_ENTITIES)) {
    return { text, prefix: undefined };
  }
  return { text: match[2] ?? "", prefix: PIPEDRIVE_HEADER_PREFIX_ENTITIES[entity] };
}

function standardChoice(entity: MappableEntity, field: string): ColumnChoice {
  return { entity, field, isCustom: false, key: "" };
}

export function suggestColumns(
  headers: readonly string[],
  target: ImportTarget,
  source: ImportSource,
  eligible: readonly EligibleField[],
  defs: readonly CustomFieldDef[] = [],
): Record<string, ColumnChoice> {
  const primary = primaryEntityOf(target);
  const offered = new Set(eligible.map((f) => `${f.entity}:${f.field}`));
  const taken = new Set<string>();

  interface Match {
    slot: string;
    choice: ColumnChoice;
    fallback: boolean;
  }

  function fromSynonym({ text, prefix }: ParsedHeader): Match | "hidden" | null {
    if (source !== "pipedrive") return null;
    const table = PIPEDRIVE_SYNONYMS[prefix ?? primary];
    if (table === undefined || !Object.hasOwn(table, text)) return null;
    const hit = table[text];
    if (hit === undefined) return null;
    if (!offered.has(`${hit.entity}:${hit.field}`)) return "hidden";
    return {
      slot: `${hit.entity}:${hit.field}`,
      choice: standardChoice(hit.entity, hit.field),
      fallback: hit.fallback === true,
    };
  }

  function fromLabel({ text, prefix }: ParsedHeader): Match | null {
    const hit = eligible.find((f) => {
      if (prefix !== undefined && f.entity !== prefix) return false;
      const labels = [normalize(f.label)];
      if (prefix === undefined) labels.push(normalize(qualifiedFieldLabel(f.entity, f.label)));
      return labels.includes(text);
    });
    if (hit === undefined) return null;
    return {
      slot: `${hit.entity}:${hit.field}`,
      choice: standardChoice(hit.entity, hit.field),
      fallback: false,
    };
  }

  function fromCustom({ text, prefix }: ParsedHeader): Match | null {
    if (prefix !== undefined && prefix !== primary) return null;
    const hit = defs.find((d) => normalize(d.name) === text);
    if (hit === undefined) return null;
    return {
      slot: `c:${hit.key}`,
      choice: { entity: primary, field: "", isCustom: true, key: hit.key },
      fallback: false,
    };
  }

  function fromPersonAlias({ text }: ParsedHeader): Match | null {
    const field = primary === "person" ? PERSON_HEADER_ALIASES.get(text) : undefined;
    if (field === undefined || !offered.has(`person:${field}`)) return null;
    return { slot: `person:${field}`, choice: standardChoice("person", field), fallback: true };
  }

  type Computed = { match: Match } | null;

  function computeMatch(parsed: ParsedHeader): Computed {
    if (parsed.prefix === null) return null;
    const synonym = fromSynonym(parsed);
    if (synonym === "hidden") return null;
    const match = synonym ?? fromLabel(parsed) ?? fromCustom(parsed) ?? fromPersonAlias(parsed);
    return match === null ? null : { match };
  }

  const computed = headers.map((header) => computeMatch(parseHeader(header, source)));
  const empty = standardChoice(primary, "");
  const out: Record<string, ColumnChoice> = {};

  function claim(index: number, fallback: boolean): void {
    const entry = computed[index];
    const header = headers[index];
    if (entry === undefined || header === undefined) return;
    if (entry === null || entry.match.fallback !== fallback) return;
    if (taken.has(entry.match.slot)) {
      out[header] = empty;
      return;
    }
    taken.add(entry.match.slot);
    out[header] = entry.match.choice;
  }

  for (let i = 0; i < computed.length; i += 1) claim(i, false);
  for (let i = 0; i < computed.length; i += 1) claim(i, true);
  for (const header of headers) {
    if (out[header] === undefined) out[header] = empty;
  }
  return out;
}
