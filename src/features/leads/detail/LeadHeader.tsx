"use client";
import { EllipsisVertical } from "lucide-react";
import { useRouter } from "next/navigation";
import type React from "react";
import { useState } from "react";
import { ArchivedBadge } from "@/components/ArchivedBadge";
import { useActionError } from "@/components/shell/ActionErrorProvider";
import { LeadActions } from "@/extensions/client/leadActions";
import { addFormCustomFieldDefs } from "@/features/custom-fields/CustomFieldCreateFields";
import { EditableHeading } from "@/features/inline-edit/EditableHeading";
import type { InlineSaveResult } from "@/features/inline-edit/useInlineEditField";
import { useLabelChipResolver } from "@/features/labels/useLabelChipResolver";
import { useDetailDrawerClose } from "@/features/navigation/detailDrawerClose";
import { settleAction } from "@/lib/actionFailure";
import { trpc } from "@/lib/trpc-client";
import { readCsrfToken } from "@/utils/csrfCookie";
import { ConvertLeadDialog } from "../ConvertLeadDialog";
import { carryCustomFields } from "../convertCustomFields";
import { type ConvertOutcome, convertFailure } from "../convertOutcome";
import { POP_ITEM, PopMenu } from "../inbox/PopMenu";
import type { LeadDetail } from "../leadRepo";
import {
  archiveLeadAction,
  bulkUpdateLeadsAction,
  convertLeadAction,
  updateLeadAction,
} from "../leadServerActions";

export function LeadHeader({ lead }: { lead: LeadDetail }): React.ReactNode {
  const router = useRouter();
  const reportError = useActionError();
  const [pending, setPending] = useState(false);
  const [convertDialogOpen, setConvertDialogOpen] = useState(false);
  const dealFieldsQ = trpc.customFields.listDefs.useQuery({ target: "deal" });
  const leadFieldsQ = trpc.customFields.listDefs.useQuery({ target: "lead" });
  const dealFields = dealFieldsQ.data ?? [];
  const carried = carryCustomFields(
    leadFieldsQ.data ?? [],
    dealFields,
    lead.customFields as Record<string, unknown>,
  );
  const archived = lead.archivedAt !== null;
  const converted = lead.convertedDealId !== null;
  const closeDrawer = useDetailDrawerClose();
  const utils = trpc.useUtils();
  const resolveLabels = useLabelChipResolver("lead");
  const labels = resolveLabels(lead.labels);

  async function convert(customFields: Record<string, unknown> = {}): Promise<ConvertOutcome> {
    setPending(true);
    const r = await settleAction(() =>
      convertLeadAction(
        { leadId: lead.id, expectedUpdatedAt: lead.updatedAt.toISOString(), customFields },
        readCsrfToken(),
      ),
    );
    setPending(false);
    if (r.ok) {
      router.push(`/deals/${r.value.dealId}`);
      return { ok: true };
    }
    return convertFailure(r.error);
  }

  async function convertWithoutDialog(): Promise<void> {
    const outcome = await convert();
    if (!outcome.ok) reportError(outcome.error ?? outcome.id);
  }

  async function updateTitle(title: string): Promise<InlineSaveResult> {
    const r = await updateLeadAction(
      { leadId: lead.id, expectedUpdatedAt: lead.updatedAt.toISOString(), title },
      readCsrfToken(),
    );
    if (r.ok) {
      router.refresh();
      return { ok: true, value: undefined };
    }
    reportError(r.error);
    return { ok: false, error: r.error };
  }

  async function leaveForList(): Promise<void> {
    if (closeDrawer !== null) closeDrawer();
    else router.push("/leads");
    await utils.lead.list.invalidate();
  }

  async function toggleArchive(): Promise<void> {
    setPending(true);
    try {
      const r = await archiveLeadAction({ leadId: lead.id, archived: !archived }, readCsrfToken());
      if (!r.ok) {
        reportError(r.error);
        return;
      }
      if (!archived) {
        await leaveForList();
        return;
      }
      router.refresh();
      await utils.lead.list.invalidate();
    } catch {
      reportError();
    } finally {
      setPending(false);
    }
  }

  async function del(): Promise<void> {
    setPending(true);
    const r = await settleAction(() =>
      bulkUpdateLeadsAction({ ids: [lead.id], change: { deleted: true } }, readCsrfToken()),
    );
    setPending(false);
    if (!r.ok) {
      reportError(r.error);
      return;
    }
    await leaveForList();
  }

  return (
    <header className="mb-4 border-b pb-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <EditableHeading title={lead.title} label="lead title" onCommit={updateTitle} />
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground empty:hidden">
            {labels.map((label) => (
              <span
                key={label.name}
                className={`rounded-full border px-2 py-0.5 text-xs font-medium ${label.classes}`}
              >
                {label.name}
              </span>
            ))}
            {archived && <ArchivedBadge />}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            disabled={pending || converted || dealFieldsQ.isLoading || leadFieldsQ.isLoading}
            onClick={() => {
              if (addFormCustomFieldDefs(dealFields).length > 0) setConvertDialogOpen(true);
              else void convertWithoutDialog();
            }}
            className="rounded-md bg-success px-3 py-1.5 text-sm font-medium text-success-foreground transition-[opacity,scale] duration-150 ease-out hover:opacity-90 active:scale-[0.96] disabled:opacity-50 motion-reduce:transition-opacity"
          >
            {converted ? "Converted" : "Convert to deal"}
          </button>
          <LeadActions lead={lead} leaveForList={leaveForList} />
          <button
            type="button"
            disabled={pending}
            onClick={() => void toggleArchive()}
            className="rounded-md border px-3 py-1.5 text-sm transition-[background-color,opacity,scale] duration-150 ease-out hover:bg-accent active:scale-[0.96] disabled:opacity-50 motion-reduce:transition-[background-color,opacity]"
          >
            {archived ? "Restore" : "Archive"}
          </button>
          <PopMenu
            triggerLabel="More lead actions"
            triggerClassName="rounded-md border p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
            align="right"
            trigger={<EllipsisVertical aria-hidden="true" className="h-4 w-4" />}
          >
            {(close) => (
              <button
                type="button"
                role="menuitem"
                className={`${POP_ITEM} text-destructive`}
                onClick={() => {
                  close();
                  void del();
                }}
              >
                Delete lead
              </button>
            )}
          </PopMenu>
        </div>
      </div>
      {convertDialogOpen && (
        <ConvertLeadDialog
          defs={dealFields}
          initialValues={carried}
          onClose={() => setConvertDialogOpen(false)}
          onConvert={convert}
          onLateFailure={(outcome) => {
            if (!outcome.ok) reportError(outcome.error ?? outcome.id);
          }}
        />
      )}
    </header>
  );
}
