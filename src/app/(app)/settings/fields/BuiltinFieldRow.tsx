"use client";
import { useRouter } from "next/navigation";
import type React from "react";
import { useActionError } from "@/components/shell/ActionErrorProvider";
import { Badge } from "@/components/ui/Badge";
import { Switch } from "@/components/ui/Switch";
import type { CustomFieldTarget } from "@/constants/customFieldTypes";
import { STRINGS } from "@/constants/strings";
import { setBuiltinFieldHiddenAction } from "@/features/custom-fields/actions";
import { readCsrfToken } from "@/utils/csrfCookie";
import type { BuiltinRow } from "./types";

const S = STRINGS.settings;

export function BuiltinFieldRow({
  entity,
  row,
}: {
  entity: CustomFieldTarget;
  row: BuiltinRow;
}): React.ReactNode {
  const router = useRouter();
  const reportError = useActionError();

  async function toggle(next: boolean): Promise<void> {
    const r = await setBuiltinFieldHiddenAction(
      { entity, key: row.key, hidden: next },
      readCsrfToken(),
    );
    if (r.ok) router.refresh();
    else reportError(r.error);
  }

  return (
    <li className="flex min-h-10 items-center gap-2 px-3 py-2 text-sm transition-colors duration-150 ease-out hover:bg-accent/30 motion-reduce:transition-none">
      <span className="font-medium">{row.label}</span>
      <Badge variant="secondary">{S.builtinBadge}</Badge>
      <span className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
        {row.locked ? (
          <span>{S.builtinAlwaysShown}</span>
        ) : (
          <>
            <span>{S.builtinHidden}</span>
            <Switch
              checked={row.hidden}
              onCheckedChange={(next) => void toggle(next)}
              label={`${S.builtinHidden}: ${row.label}`}
            />
          </>
        )}
      </span>
    </li>
  );
}
