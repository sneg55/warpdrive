import Link from "next/link";
import type { ReactNode } from "react";
import { STRINGS } from "@/constants/strings";
import { can } from "@/features/permissions/can";
import { createContext } from "@/server/trpc/context";
import { SettingsHeading } from "../SettingsHeading";
import { SettingsPage } from "../SettingsSurface";
import { ImportHistory } from "./ImportHistory";

export const metadata = { title: STRINGS.settings.importer.title };

export default async function ImportPage(): Promise<ReactNode> {
  const { actor } = await createContext();
  if (actor === null) {
    return <p className="text-sm text-destructive">{STRINGS.settings.requiresAuth}</p>;
  }
  if (!can(actor, "data.import")) {
    return <p className="text-sm text-destructive">{STRINGS.settings.importer.requiresImport}</p>;
  }
  return (
    <SettingsPage className="max-w-3xl">
      <SettingsHeading
        title={STRINGS.settings.importer.title}
        description={STRINGS.settings.importer.subtitle}
        actions={
          <Link
            href="/settings/import/new"
            className="rounded-md bg-action px-3 py-1.5 text-sm font-medium text-action-foreground transition-transform hover:opacity-90 active:scale-[0.96]"
          >
            {STRINGS.settings.importer.newImport}
          </Link>
        }
      />
      <ImportHistory />
    </SettingsPage>
  );
}
