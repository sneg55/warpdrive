import { z } from "zod";
import { DEFAULT_IMPORT_SOURCE, IMPORT_SOURCES } from "@/constants/importSources";
import { IMPORT_TARGETS, targetsFor } from "./importFields";
import { DEFAULT_WIZARD_START, type WizardStart } from "./wizardState";

const wizardStartSchema = z.object({
  source: z.enum(IMPORT_SOURCES).catch(DEFAULT_IMPORT_SOURCE),
  target: z.enum(IMPORT_TARGETS).catch(DEFAULT_WIZARD_START.target),
});

export function parseWizardStart(
  params: Record<string, string | string[] | undefined>,
): WizardStart {
  const { source, target } = wizardStartSchema.parse(params);
  return {
    source,
    target: targetsFor(source).includes(target) ? target : DEFAULT_WIZARD_START.target,
  };
}

export function importWizardHref({ source, target }: WizardStart): string {
  return `/settings/import/new?${new URLSearchParams({ source, target }).toString()}`;
}
