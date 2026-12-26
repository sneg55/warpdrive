import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import type React from "react";
import { Alert, AlertDescription } from "@/components/ui/Alert";
import { buttonVariants } from "@/components/ui/Button";
import { IMPORTER_STRINGS } from "@/constants/importerStrings";
import { SETUP_STRINGS as S } from "@/constants/setupStrings";
import { importWizardHref } from "@/features/import/wizardStart";
import type { SetupFile, SetupFileStatus } from "../setupState";
import { ChecklistRow, type ChecklistStatus } from "./ChecklistRow";

const ROW_STATUS: Record<SetupFileStatus, ChecklistStatus> = {
  missing: "open",
  partial: "partial",
  imported: "done",
};

function ImportLink({ file }: { file: SetupFile }): React.ReactNode {
  if (file.status === "imported") return null;
  const name = IMPORTER_STRINGS[file.target];
  const again = file.status === "partial";
  return (
    <Link
      href={importWizardHref({ source: "pipedrive", target: file.target })}
      aria-label={again ? S.importAgainLabel(name) : S.importFileLabel(name)}
      className={buttonVariants({ variant: "outline", size: "sm" })}
    >
      {again ? S.importAgain : S.importFile}
    </Link>
  );
}

export function PipedriveFiles({
  files,
  hasTeammates,
}: {
  files: SetupFile[];
  hasTeammates: boolean;
}): React.ReactNode {
  return (
    <div className="mt-3 space-y-3 pl-7">
      {!hasTeammates && (
        <Alert role="note">
          <TriangleAlert aria-hidden="true" className="size-4" />
          <AlertDescription>{S.ownerWarning}</AlertDescription>
        </Alert>
      )}
      <p className="text-sm text-muted-foreground">{S.pipedriveOrder}</p>
      <ol className="space-y-2">
        {files.map((file, i) => (
          <ChecklistRow
            key={file.target}
            status={ROW_STATUS[file.status]}
            label={`${i + 1}. ${IMPORTER_STRINGS[file.target]}`}
            detail={file.status === "partial" ? S.statusPartial : undefined}
            actions={<ImportLink file={file} />}
          />
        ))}
      </ol>
    </div>
  );
}
