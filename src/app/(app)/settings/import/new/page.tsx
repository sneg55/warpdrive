import type { ReactNode } from "react";
import { STRINGS } from "@/constants/strings";
import { db } from "@/db/client";
import { listDefs } from "@/features/custom-fields/defsRepo";
import { listHiddenBuiltins } from "@/features/custom-fields/hiddenBuiltinsRepo";
import { parseWizardStart } from "@/features/import/wizardStart";
import { can } from "@/features/permissions/can";
import { openSetupFor } from "@/features/setup/setupState";
import { createContext } from "@/server/trpc/context";
import { ImportWizard } from "../ImportWizard";

export const metadata = { title: STRINGS.settings.importer.title };

export default async function NewImportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactNode> {
  const { actor } = await createContext();
  if (actor === null) {
    return <p className="text-sm text-destructive">{STRINGS.settings.requiresAuth}</p>;
  }
  if (!can(actor, "data.import")) {
    return <p className="text-sm text-destructive">{STRINGS.settings.importer.requiresImport}</p>;
  }

  const start = parseWizardStart(await searchParams);
  const signal = AbortSignal.timeout(5000);
  const openSetup = await openSetupFor(db, actor, signal);
  const personDefs = await listDefs(db, "person", {}, signal);
  const orgDefs = await listDefs(db, "organization", {}, signal);
  const dealDefs = await listDefs(db, "deal", {}, signal);
  const activityDefs = await listDefs(db, "activity", {}, signal);
  const leadDefs = await listDefs(db, "lead", {}, signal);
  const hidden = await listHiddenBuiltins(db, signal);
  const hiddenBuiltins = {
    person: [...hidden.person],
    organization: [...hidden.organization],
    deal: [...hidden.deal],
    activity: [...hidden.activity],
    lead: [...hidden.lead],
  };

  return (
    <ImportWizard
      personDefs={personDefs}
      orgDefs={orgDefs}
      dealDefs={dealDefs}
      activityDefs={activityDefs}
      leadDefs={leadDefs}
      hiddenBuiltins={hiddenBuiltins}
      canCreateFields={can(actor, "metadata.manage")}
      start={start}
      backToSetup={openSetup !== null}
    />
  );
}
