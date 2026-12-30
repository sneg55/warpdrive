import { Download } from "lucide-react";
import type { ReactNode } from "react";
import { buttonVariants } from "@/components/ui/buttonVariants";
import { EXPORT_ENTITIES } from "@/constants/exportEntities";
import { STRINGS } from "@/constants/strings";
import { can } from "@/features/permissions/can";
import { createContext } from "@/server/trpc/context";
import { SettingsHeading } from "../SettingsHeading";
import { SettingsCard, SettingsPage } from "../SettingsSurface";

const COPY = STRINGS.settings.exporter;

export const metadata = { title: COPY.title };

export default async function ExportPage(): Promise<ReactNode> {
  const { actor } = await createContext();
  if (actor === null) {
    return <p className="text-sm text-destructive">{STRINGS.settings.requiresAuth}</p>;
  }
  if (!can(actor, "data.export")) {
    return <p className="text-sm text-destructive">{COPY.requiresExport}</p>;
  }
  return (
    <SettingsPage>
      <SettingsHeading title={COPY.title} description={COPY.subtitle} />
      <SettingsCard>
        <ul className="divide-y">
          {EXPORT_ENTITIES.map((entity) => (
            <li key={entity} className="flex items-center justify-between gap-4 px-5 py-3">
              <span className="text-sm font-medium">{COPY.entities[entity]}</span>
              <a
                href={`/settings/export/${entity}`}
                download
                aria-label={COPY.downloadLabel(COPY.entities[entity])}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <Download aria-hidden="true" className="size-4" />
                {COPY.download}
              </a>
            </li>
          ))}
        </ul>
      </SettingsCard>
    </SettingsPage>
  );
}
