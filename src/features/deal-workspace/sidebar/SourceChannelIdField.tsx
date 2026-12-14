"use client";
import { useRouter } from "next/navigation";
import type React from "react";
import { updateDealAction } from "@/features/deals/updateAction";
import { InlineTextField } from "@/features/inline-edit/InlineTextField";
import type { ReportedError } from "@/types/reportedError";
import { err, ok, type Result } from "@/types/result";
import { readCsrfToken } from "@/utils/csrfCookie";
import { FieldRow } from "./FieldRow";

interface SourceChannelIdFieldProps {
  dealId: string;
  updatedAt: string | Date;
  sourceChannelId: string | null;
}

export function SourceChannelIdField({
  dealId,
  updatedAt,
  sourceChannelId,
}: SourceChannelIdFieldProps): React.ReactNode {
  const router = useRouter();
  const expectedUpdatedAt = new Date(updatedAt).toISOString();

  async function save(value: string): Promise<Result<unknown, ReportedError>> {
    const trimmed = value.trim();
    const r = await updateDealAction(
      { dealId, expectedUpdatedAt, sourceChannelId: trimmed === "" ? null : trimmed },
      readCsrfToken(),
    );
    router.refresh();
    return r.ok ? ok(r.deal) : err(r.error);
  }

  return (
    <FieldRow label="Channel ID" empty={sourceChannelId === null}>
      <InlineTextField label="Channel ID" value={sourceChannelId ?? ""} onSave={save} />
    </FieldRow>
  );
}
